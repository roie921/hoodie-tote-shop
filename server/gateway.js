import { createHmac, timingSafeEqual } from 'node:crypto'

// Isolated, provisional merchant contract. Keep disabled until confirmed by Botxon.
export function verifySignature(raw, header, secret) {
  if (!secret || typeof header !== 'string' || !/^sha256=[0-9a-f]{64}$/i.test(header)) return false
  const digest = createHmac('sha256', secret).update(raw).digest()
  return timingSafeEqual(digest, Buffer.from(header.slice(7), 'hex'))
}
export function safeUrl(value) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Invalid URL')
  return url.href
}
async function gateway(path, init) {
  const base = safeUrl(process.env.BOTXON_GATEWAY_URL).replace(/\/$/, '')
  const response = await fetch(base + path, {
    ...init,
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + process.env.BOTXON_GATEWAY_KEY,
      ...init?.headers,
    },
  })
  if (!response.ok) throw new Error('Payment gateway unavailable')
  return response.json()
}
export async function issueInvoice(payment) {
  const result = await gateway('/invoices', {
    method: 'POST',
    headers: { 'Idempotency-Key': payment.id },
    body: JSON.stringify({
      order_id: payment.order_id,
      amount: payment.amount,
      currency: 'MNT',
      callback_url: new URL('/api/payments/webhook', safeUrl(process.env.APP_ORIGIN)).href,
    }),
  })
  if (typeof result.invoice_id !== 'string' || !result.invoice_id) throw new Error('Missing invoice')
  return { invoice_id: result.invoice_id, checkout_url: safeUrl(result.checkout_url), status: 'pending' }
}
export async function reconcile(db, payment) {
  if (payment.status === 'paid') return true
  const id = payment.invoice_id
  if (!id || payment.status !== 'pending') return false
  const receipt = await gateway('/invoices/' + encodeURIComponent(id))
  if (receipt.status !== 'paid') return false
  if (
    receipt.invoice_id !== id ||
    receipt.order_id !== payment.order_id ||
    receipt.currency !== 'MNT' ||
    receipt.amount !== payment.amount
  )
    throw new Error('Payment mismatch')
  const { error } = await db.rpc('settle_payment', {
    invoice: id,
    expected_order: payment.order_id,
    paid_amount: receipt.amount,
    paid_currency: 'MNT',
  })
  if (error) throw error
  return true
}
