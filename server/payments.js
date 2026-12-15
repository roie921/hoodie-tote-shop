import { createClient } from '@supabase/supabase-js'
import { waitUntil } from '@vercel/functions'
import { setTimeout as delay } from 'node:timers/promises'
import { InvoiceRejected, safeUrl } from './checkout.js'
import { botxonEnabled, issueInvoice, reconcile, verifySignature } from './gateway.js'

const env = process.env
const isUuid = (value) => typeof value === 'string' &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)

export function methods() {
  return { botxon: Boolean(env.SUPABASE_SERVICE_ROLE_KEY && env.VITE_SUPABASE_URL && botxonEnabled()) }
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

function checkout(payment, order) {
  const details = { amount: order.total_price, expiresAt: order.expires_at }
  if (payment.checkout_data) return respond({ ...details, botxon: payment.checkout_data })
  return respond({ ...details, url: safeUrl(payment.checkout_url) })
}

async function reserve(db, order, existing) {
  if (existing) {
    if (existing.status === 'paid') return respond({ paid: true })
    if (existing.status === 'pending') return checkout(existing, order)
    // A timed-out invoice request might have succeeded. Never replay it blindly.
    return respond({ error: 'creating' }, 409)
  }
  const { data: payment, error: insertError } = await db.from('payments').insert({
    order_id: order.id, amount: order.total_price, provider: 'botxon',
  }).select('*').single()
  if (insertError?.code === '23505') return respond({ error: 'creating' }, 409)
  if (insertError) throw insertError
  let issued
  try {
    issued = await issueInvoice(payment)
  } catch (error) {
    if (error instanceof InvoiceRejected) {
      await db.from('payments').update({ status: 'failed' }).eq('id', payment.id).eq('status', 'creating')
      if (error.status === 429) return respond({ error: 'busy' }, 429)
    }
    throw error
  }
  const result = await db.from('payments').update(issued)
    .eq('id', payment.id).eq('order_id', order.id).eq('status', 'creating').select('id').maybeSingle()
  if (result.error || !result.data) throw new Error('Could not attach invoice')
  return checkout(issued, order)
}

export function endpoint(action) {
  return async function handler(req) {
    if (req.method !== 'POST') return respond({}, 405)
    if (!methods().botxon) return respond({ error: 'unavailable' }, 503)
    try {
      const db = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
      if (action === 'webhook') return await botxonCallback(req, db)
      const token = req.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1]
      if (!token) return respond({}, 401)
      const { data: { user }, error: authError } = await db.auth.getUser(token)
      if (authError || !user) return respond({}, 401)
      const body = await req.json().catch(() => null)
      const orderId = body?.orderId
      if (!isUuid(orderId)) return respond({}, 400)
      if (body.provider != null && body.provider !== 'botxon') return respond({}, 400)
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
      if (existing && (existing.provider !== 'botxon' || existing.amount !== order.total_price ||
        existing.currency !== 'MNT')) return respond({}, 409)
      if (action === 'status') {
        if (!existing) return respond({ paid: false })
        const state = await reconcile(db, existing)
        return respond({ paid: state === 'paid', failed: state === 'failed' })
      }
      return await reserve(db, order, existing)
    } catch {
      return respond({ error: 'payment_error' }, 502)
    }
  }
}
