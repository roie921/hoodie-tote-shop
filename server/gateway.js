import { createHmac, timingSafeEqual } from 'node:crypto'
import { InvoiceRejected, paymentPreview } from './checkout.js'

const env = process.env
const api = 'https://botxon.chat/api/gateway/v1/invoices'

export function botxonEnabled() {
  // The gateway URL is registered with Botxon. Never send its key to another host.
  return (env.BOTXON_ENABLED == null || env.BOTXON_ENABLED === 'true') &&
    env.BOTXON_GATEWAY_URL?.replace(/\/$/, '') === 'https://botxon.chat' &&
    Boolean(env.BOTXON_GATEWAY_KEY && env.BOTXON_WEBHOOK_SECRET)
}

export function verifySignature(raw, header, secret) {
  if (!secret || typeof header !== 'string' || !/^sha256=[0-9a-f]{64}$/i.test(header)) return false
  const digest = createHmac('sha256', secret).update(raw).digest()
  return timingSafeEqual(digest, Buffer.from(header.slice(7), 'hex'))
}

async function gateway(id, body) {
  if (!botxonEnabled()) throw new Error('Botxon is disabled')
  const response = await fetch(id ? api + '/' + encodeURIComponent(id) : api, {
    method: id ? 'GET' : 'POST',
    signal: AbortSignal.timeout(6000),
    redirect: 'error',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + env.BOTXON_GATEWAY_KEY,
    },
    body: body && JSON.stringify(body),
  })
  if (!id && [400, 401, 429, 502].includes(response.status))
    throw new InvoiceRejected('Botxon invoice rejected', response.status)
  if (!response.ok) throw new Error('Payment gateway unavailable')
  return response.json()
}

function matches(payment, value) {
  const order = payment.order_id || payment.cancelled_order_id
  return Boolean(order && value.orderRef === order && payment.currency === 'MNT' &&
    Number.isSafeInteger(value.amount) && value.amount > 0 && value.amount === payment.amount)
}

export async function issueInvoice(payment) {
  const result = await gateway(null, {
    amount: payment.amount,
    description: 'AG #' + payment.order_id.slice(0, 8),
    orderRef: payment.order_id,
  })
  if (typeof result.id !== 'string' || !result.id.trim() || !matches(payment, result))
    throw new Error('Botxon invoice mismatch')
  return { invoice_id: result.id, checkout_data: await paymentPreview(result), status: 'pending' }
}

// A signed notification is a request to recheck the invoice, never proof on its own.
export async function reconcile(db, payment, event) {
  if (payment.provider !== 'botxon' || payment.sandbox) throw new Error('Unexpected provider')
  const id = payment.invoice_id
  if (event && (event.invoiceId !== id || !matches(payment, event) ||
    (payment.payment_id && payment.payment_id !== event.paymentId)))
    throw new Error('Botxon notification mismatch')
  if (payment.status === 'paid' && (!event || payment.payment_id)) return 'paid'
  if (payment.review_at) return 'review'
  if (!id || !['pending','paid'].includes(payment.status)) return 'pending'
  const receipt = await gateway(id)
  if (receipt.id !== id || !matches(payment, receipt)) throw new Error('Payment mismatch')
  if (receipt.status === 'pending') return 'pending'
  if (receipt.status === 'failed' && !event && payment.status === 'pending') {
    const { error } = await db.from('payments').update({ status: 'failed' })
      .eq('id', payment.id).eq('status', 'pending')
    if (error) throw error
    return 'failed'
  }
  if (receipt.status !== 'paid') throw new Error('Unconfirmed receipt')
  if (event && !payment.payment_id) {
    // Polling may have completed first. Preserve the transaction reference from the webhook.
    const { error } = await db.from('payments').update({
      callback_at: new Date().toISOString(), payment_id: event.paymentId,
    }).eq('id', payment.id).eq('provider', 'botxon').is('payment_id', null)
    if (error) throw error
  }
  if (payment.status === 'paid') return 'paid'
  if (!payment.order_id) {
    const { error } = await db.from('payments').update({ review_at: new Date().toISOString() })
      .eq('id', payment.id).eq('provider', 'botxon').is('order_id', null).is('review_at', null)
    if (error) throw error
    return 'review'
  }
  const { error } = await db.rpc('settle_payment', {
    invoice: id,
    expected_order: payment.order_id,
    paid_amount: receipt.amount,
    paid_currency: 'MNT',
  })
  if (error) throw error
  return 'paid'
}
