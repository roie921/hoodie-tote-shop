import { createClient } from '@supabase/supabase-js'
import { issueInvoice, reconcile, verifySignature } from './gateway.js'
const env = process.env
function available() {
  return (
    env.BOTXON_ENABLED === 'true' &&
    env.BOTXON_GATEWAY_URL &&
    env.BOTXON_GATEWAY_KEY &&
    env.BOTXON_WEBHOOK_SECRET &&
    env.APP_ORIGIN &&
    env.SUPABASE_SERVICE_ROLE_KEY &&
    env.VITE_SUPABASE_URL
  )
}

function respond(body = {}, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}
export function endpoint(action) {
  return async function handler(req) {
    if (req.method !== 'POST') return respond({}, 405)
    if (!available()) return respond({ error: 'unavailable' }, 503)
    try {
      const db = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
      if (action === 'webhook') {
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
        const { invoice_id } = JSON.parse(raw.toString('utf8'))
        if (typeof invoice_id !== 'string' || !invoice_id) return respond({}, 400)
        const { data: payment, error } = await db
          .from('payments')
          .select('*')
          .eq('invoice_id', invoice_id)
          .single()
        if (error) throw error
        return respond({ paid: await reconcile(db, payment) }, 200)
      }
      const token = req.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1]
      if (!token) return respond({}, 401)
      const {
        data: { user },
        error: authError,
      } = await db.auth.getUser(token)
      if (authError || !user) return respond({}, 401)
      const orderId = (await req.json())?.orderId
      if (typeof orderId !== 'string' || !/^[0-9a-f-]{36}$/i.test(orderId)) return respond({}, 400)
      const { data: order, error: readError } = await db
        .from('orders')
        .select('id,total_price,paid_at,request_id,status,expires_at')
        .eq('id', orderId)
        .eq('user_id', user.id)
        .maybeSingle()
      if (readError) throw readError
      if (!order?.request_id) return respond({}, 404)
      if (order.paid_at) return respond({ paid: true })
      if (order.expires_at && Date.parse(order.expires_at) <= Date.now()) return respond({}, 409)
      if (order.status !== 'pending' || order.total_price <= 0) return respond({}, 409)
      const { data: existing, error } = await db
        .from('payments')
        .select('*')
        .eq('order_id', orderId)
        .neq('status', 'failed')
        .maybeSingle()
      if (error) throw error
      if (action === 'status') return respond({ paid: existing ? await reconcile(db, existing) : false })
      if (existing?.checkout_url) return respond({ url: existing.checkout_url })
      let payment = existing
      if (!payment) {
        const { data, error: insertError } = await db
          .from('payments')
          .insert({ order_id: orderId, amount: order.total_price })
          .select('*')
          .single()
        if (insertError?.code === '23505') return respond({}, 409)
        if (insertError) throw insertError
        payment = data
      } else if (Date.now() - Date.parse(payment.created_at) < 30000) return respond({}, 409)
      // A timeout retries with the original idempotency key.
      const issued = await issueInvoice(payment)
      const { error: updateError } = await db
        .from('payments')
        .update(issued)
        .eq('id', payment.id)
        .eq('status', 'creating')
        .select('id')
        .single()
      if (updateError) throw updateError
      return respond({ url: issued.checkout_url })
    } catch {
      return respond({ error: 'payment_error' }, 502)
    }
  }
}
