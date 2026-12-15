import { createClient } from '@supabase/supabase-js'
import { waitUntil } from '@vercel/functions'
import { setTimeout as delay } from 'node:timers/promises'
import { InvoiceRejected, safeUrl } from './checkout.js'
import { botxonEnabled, issueInvoice, reconcile, verifySignature } from './gateway.js'
import { callbackReference, cancelQpay, confirmQpay, issueQpay, qpayEnabled } from './qpay.js'

const env = process.env
const isUuid = (value) => typeof value === 'string' &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)

function https(value) {
  try { return Boolean(safeUrl(value)) } catch { return false }
}

export function methods() {
  const ready = Boolean(env.SUPABASE_SERVICE_ROLE_KEY && env.VITE_SUPABASE_URL)
  const qpay = ready && qpayEnabled() && https(env.APP_ORIGIN)
  return {
    qpay,
    botxon: ready && botxonEnabled(),
    sandbox: qpay && env.QPAY_ENV === 'sandbox',
  }
}
export function respond(body = {}, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

async function checkNotification(db, event) {
  // A single delivery may arrive before the invoice is visible or while the gateway is busy.
  for (const pause of [0, 1000, 3000]) {
    if (pause) await delay(pause)
    try {
      const { data: payment, error } = await db.from('payments').select('*')
        .eq('provider', 'botxon').eq('invoice_id', event.invoiceId).maybeSingle()
      if (!error && payment && await reconcile(db, payment, event) !== 'pending') return
    } catch {
      // Retry without writing customer or payment data to application logs.
    }
  }
  console.warn('Botxon notification awaiting reconciliation')
}

async function botxonCallback(req, db) {
  const chunks = []
  let length = 0
  if (!req.body) return respond({}, 400)
  for await (const chunk of req.body) {
    length += chunk.length
    if (length > 65536) return respond({}, 413)
    chunks.push(Buffer.from(chunk))
  }
  const raw = Buffer.concat(chunks)
  if (!verifySignature(raw, req.headers.get('x-botxon-signature'), env.BOTXON_WEBHOOK_SECRET))
    return respond({}, 401)
  let event
  try { event = JSON.parse(raw.toString('utf8')) } catch { return respond({}, 400) }
  if (event?.event !== 'invoice.paid') return respond({ ignored: true })
  if (!isUuid(event.orderRef) || typeof event.invoiceId !== 'string' || !event.invoiceId.trim() ||
    typeof event.paymentId !== 'string' || !event.paymentId.trim() ||
    !Number.isSafeInteger(event.amount) || event.amount <= 0) return respond({}, 400)
  // Acknowledge within Botxon's 8-second window, independently of upstream latency.
  waitUntil(checkNotification(db, event))
  return respond({ ok: true })
}

async function qpayCallback(req, db) {
  const ref = callbackReference(req.url)
  if (!ref) return respond({}, 401)
  const { data: payment, error } = await db.from('payments').select('*')
    .eq('provider', 'qpay').eq('sandbox', env.QPAY_ENV === 'sandbox').eq('id', ref).maybeSingle()
  if (error) throw error
  if (!payment) return respond({}, 404)
  if (!payment.callback_at) {
    payment.callback_at = new Date().toISOString()
    const stamp = await db.from('payments').update({ callback_at: payment.callback_at })
      .eq('id', ref).is('callback_at', null)
    if (stamp.error) throw stamp.error
  }
  const state = await confirmQpay(db, payment)
  if (state === 'pending') return respond({}, 503)
  return new Response('SUCCESS', { headers: { 'Cache-Control': 'no-store' } })
}

function checkout(payment) {
  if (payment.provider === 'qpay') return respond({ qpay: payment.checkout_data, sandbox: payment.sandbox })
  if (payment.checkout_data) return respond({ botxon: payment.checkout_data })
  return respond({ url: safeUrl(payment.checkout_url) })
}

async function reserve(db, order, userId, provider, existing) {
  let payment = existing
  if (payment) {
    if (payment.provider !== provider)
      return respond({ error: 'other_provider', provider: payment.provider }, 409)
    if (payment.status === 'paid') return respond({ paid: true })
    if (payment.status === 'pending') return checkout(payment)
    // Neither API guarantees a safe replay after a lost POST response.
    return respond({ error: 'creating' }, 409)
  } else {
    const { data, error } = await db.from('payments').insert({
      order_id: order.id, amount: order.total_price, provider,
      sandbox: provider === 'qpay' && env.QPAY_ENV === 'sandbox',
    }).select('*').single()
    if (error?.code === '23505') return respond({ error: 'creating' }, 409)
    if (error) throw error
    payment = data
  }
  let issued
  try {
    issued = provider === 'qpay' ? await issueQpay(payment, userId) : await issueInvoice(payment)
  } catch (error) {
    if (error instanceof InvoiceRejected) {
      await db.from('payments').update({ status: 'failed' }).eq('id', payment.id).eq('status', 'creating')
      if (error.status === 429) return respond({ error: 'busy' }, 429)
    }
    throw error
  }
  const result = await db.from('payments').update(issued)
    .eq('id', payment.id).eq('order_id', order.id).eq('status', 'creating').select('id').maybeSingle()
  if (result.error || !result.data) {
    // The order may have expired while the gateway was responding.
    if (provider === 'qpay' && (!result.error || result.error.code === 'P0001'))
      await cancelQpay(issued.invoice_id)
    throw new Error('Could not attach invoice')
  }
  return checkout({ ...payment, ...issued })
}

// Use the caller's RLS permissions for both customers and administrators.
async function cancelOrder(token, orderId) {
  const db = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: 'Bearer ' + token } },
  })
  const { data: payment, error } = await db.from('payments')
    .select('invoice_id,sandbox,provider,status').eq('order_id', orderId)
    .eq('provider', 'qpay').in('status', ['creating', 'pending']).maybeSingle()
  if (error) throw error
  if (!payment || payment.sandbox !== (env.QPAY_ENV === 'sandbox')) return respond({}, 409)
  if (payment.status === 'pending') {
    if (!payment.invoice_id) return respond({}, 409)
    await cancelQpay(payment.invoice_id)
  }
  const result = await db.rpc('change_order_status', { order_key: orderId, next_status: 'cancelled' })
  if (result.error) throw result.error
  return respond({ cancelled: result.data })
}

export function endpoint(action) {
  return async function handler(req) {
    if (req.method !== 'POST') return respond({}, 405)
    const enabled = methods()
    if ((!enabled.qpay && !enabled.botxon) || (action === 'webhook' && !enabled.botxon) ||
        (['cancel', 'qpay'].includes(action) && !enabled.qpay)) return respond({ error: 'unavailable' }, 503)
    try {
      const db = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
      if (action === 'webhook') return await botxonCallback(req, db)
      if (action === 'qpay') return await qpayCallback(req, db)
      const token = req.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1]
      if (!token) return respond({}, 401)
      const { data: { user }, error: authError } = await db.auth.getUser(token)
      if (authError || !user) return respond({}, 401)
      const body = await req.json().catch(() => null)
      const orderId = body?.orderId
      if (!isUuid(orderId)) return respond({}, 400)
      if (action === 'cancel') return await cancelOrder(token, orderId)
      const { data: order, error: readError } = await db.from('orders')
        .select('id,total_price,paid_at,request_id,status,expires_at')
        .eq('id', orderId).eq('user_id', user.id).maybeSingle()
      if (readError) throw readError
      if (!order?.request_id) return respond({}, 404)
      if (order.paid_at) return respond({ paid: true })
      if (order.expires_at && Date.parse(order.expires_at) <= Date.now()) return respond({}, 409)
      if (order.status !== 'pending' || !Number.isSafeInteger(order.total_price) || order.total_price <= 0)
        return respond({}, 409)
      const { data: existing, error } = await db.from('payments').select('*')
        .eq('order_id', orderId).neq('status', 'failed').maybeSingle()
      if (error) throw error
      // Old clients sent no provider and used the original gateway.
      const provider = action === 'status' ? existing?.provider : (body.provider ?? 'botxon')
      if (action === 'status' && !existing) return respond({ paid: false })
      if (!['qpay', 'botxon'].includes(provider)) return respond({}, 400)
      if (!enabled[provider]) return respond({ error: 'unavailable' }, 503)
      if (existing && (existing.amount !== order.total_price || existing.currency !== 'MNT' ||
        (existing.provider === 'qpay' && existing.sandbox !== enabled.sandbox))) return respond({}, 409)
      if (action === 'status') {
        if (provider === 'botxon') {
          const state = await reconcile(db, existing)
          return respond({ paid: state === 'paid', failed: state === 'failed' })
        }
        const state = await confirmQpay(db, existing)
        return respond({ paid: state === 'paid', sandboxConfirmed: state === 'sandbox' })
      }
      return await reserve(db, order, user.id, provider, existing)
    } catch {
      return respond({ error: 'payment_error' }, 502)
    }
  }
}
