import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GET as methods, POST as invoice } from '../api/payments/invoice.js'
import { POST as callback } from '../api/payments/qpay.js'
import { POST as cancel } from '../api/payments/cancel.js'
import { POST as status } from '../api/payments/status.js'
import { confirmQpay, issueQpay } from '../server/qpay.js'

const userId = 'd113ea2f-866c-4f69-a794-084bac86525d'
const orderId = '7a8314ba-7de3-45a8-b599-b0ff17fc7ddb'
const paymentId = '99050ba8-2ae8-41c4-97b9-d6f082658a39'
const receipt = { payment_id: '493622150113497', payment_status: 'PAID', payment_amount: '100.00',
  payment_currency: 'MNT', object_type: 'INVOICE', object_id: 'invoice-id' }
const post = (body) => new Request('https://shop.test/api/payments/invoice', {
  method: 'POST', headers: { Authorization: 'Bearer user-jwt' }, body: JSON.stringify({ orderId, ...body }),
})
const notify = (url) => callback(new Request(url, { method: 'POST', body: '{"paid":true,"amount":1}' }))

function setup(t, options = {}) {
  Object.assign(process.env, {
    VITE_SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'service',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'public', APP_ORIGIN: 'https://shop.test',
    QPAY_ENV: 'production', QPAY_CLIENT_ID: 'merchant', QPAY_CLIENT_SECRET: 'secret-' + t.name,
    QPAY_INVOICE_CODE: 'ORDER', VERCEL_ENV: 'test', BOTXON_ENABLED: 'true',
    BOTXON_GATEWAY_URL: 'https://botxon.chat', BOTXON_GATEWAY_KEY: 'gateway',
    BOTXON_WEBHOOK_SECRET: 'hook',
  })
  const state = { calls: [], tokens: 0, payment: null, issued: 0, settlements: 0, ...options }
  t.mock.method(globalThis, 'fetch', async (input, init = {}) => {
    const u = new URL(input.url || input)
    const path = u.pathname
    const json = (data) => Response.json(data)
    const body = init.body ? JSON.parse(init.body) : null
    const headers = new Headers(init.headers)
    state.calls.push(path)
    if (u.host === 'db.test') {
      if (path === '/auth/v1/user') return json({ id: userId })
      if (path === '/rest/v1/orders') {
        assert.equal(u.searchParams.get('user_id'), 'eq.' + userId)
        return json(state.noOrder ? [] : [{ id: orderId, total_price: 100, request_id: 'request', status: 'pending' }])
      }
      if (path === '/rest/v1/payments') {
        if (init.method === 'POST') {
          assert.equal(body.amount, 100)
          state.payment = { id: paymentId, status: 'creating', currency: 'MNT', ...body }
          return json(state.payment)
        }
        if (init.method === 'PATCH') {
          Object.assign(state.payment, body)
          return json({ id: paymentId })
        }
        if (u.searchParams.get('id')) assert.equal(u.searchParams.get('id'), 'eq.' + paymentId)
        if (state.cancel) assert.equal(headers.get('authorization'), 'Bearer user-jwt')
        return json(state.payment && state.payment.status !== 'failed' ? [state.payment] : [])
      }
      if (path === '/rest/v1/rpc/settle_qpay_payment') {
        assert.deepEqual(body, { payment_key: paymentId, expected_order: orderId, paid_amount: 100,
          paid_currency: 'MNT', invoice: 'invoice-id', receipt: receipt.payment_id })
        state.settlements++
        state.payment.status = 'paid'
        return json('paid')
      }
      if (path === '/rest/v1/rpc/settle_payment') {
        assert.deepEqual(body, { invoice: 'botxon-1', expected_order: orderId, paid_amount: 100, paid_currency: 'MNT' })
        state.payment.status = 'paid'
        state.settlements++
        return json(true)
      }
      if (path === '/rest/v1/rpc/change_order_status') {
        assert.equal(headers.get('authorization'), 'Bearer user-jwt')
        assert.deepEqual(body, { order_key: orderId, next_status: 'cancelled' })
        return json(true)
      }
    }
    if (u.host === 'botxon.chat' && path === '/api/gateway/v1/invoices') {
      assert.equal(headers.get('authorization'), 'Bearer gateway')
      assert.equal(init.method, 'POST')
      assert.deepEqual(body, { amount: 100, orderRef: orderId, description: 'AG #' + orderId.slice(0,8) })
      if (state.botxonError) return new Response(null, { status: state.botxonError })
      if (state.timeout) throw new Error('No response')
      return json({ id: 'botxon-1', amount: 100, orderRef: orderId,
        qrImage: null, qrText: 'qr-text-123', shortUrl: 'https://s.qpay.mn/botxon',
        urls: [{ name:'Bank',link:'bank://q?qr=123' }, {name:'Unsafe',link:'javascript://bad'}] })
    }
    if (u.host === 'botxon.chat' && path === '/api/gateway/v1/invoices/botxon-1') {
      assert.equal(init.method, 'GET')
      assert.equal(headers.get('authorization'), 'Bearer gateway')
      return json({ id:'botxon-1', status:state.botxonStatus || 'pending', amount:100, orderRef:orderId })
    }
    assert.equal(u.host, process.env.QPAY_ENV === 'production' ? 'merchant.qpay.mn' : 'merchant-sandbox.qpay.mn')
    if (path === '/v2/auth/token') {
      assert.equal(headers.get('authorization'), 'Basic ' +
        Buffer.from('merchant:' + process.env.QPAY_CLIENT_SECRET).toString('base64'))
      return json({ access_token: 'token' + (++state.tokens), expires_in: Math.floor(Date.now() / 1000) + 600 })
    }
    assert.equal(headers.get('authorization'), 'Bearer token' + state.tokens)
    if (path === '/v2/invoice') {
      state.issued++
      if (state.authFail || (state.retry && state.issued === 1)) return new Response(null, {status:403})
      if (state.timeout) throw new Error('Network failure')
      state.body = body
      return json({ invoice_id: receipt.object_id, qr_image: 'iVBORw0KGgoAAA==',
        qPay_shortUrl: 'https://s.qpay.mn/test', urls: [
          {name:'unsafe', link:'javascript://bad'},
          {name:'Bank', link:'bank://q?test=123+456'},
        ] })
    }
    if (path === '/v2/payment/check') {
      assert.deepEqual(body, {object_type:'INVOICE', object_id:'invoice-id',offset:{page_number:1,page_limit:100}})
      return json({ count:1, paid_amount:'100.00', rows:[state.receipt || receipt] })
    }
    if (path === '/v2/payment/' + receipt.payment_id) return json(receipt)
    if (path === '/v2/invoice/invoice-id' && init.method === 'DELETE') return new Response(null, {status:200})
    throw new Error('Unexpected request')
  })
  return state
}

test('QPay binds a single invoice and an authenticated callback to the stored order', async (t) => {
  const state = setup(t, { retry: true, receipt: { ...receipt, object_id: undefined } })
  assert.deepEqual(await methods().json(), { qpay:true, botxon:true, sandbox:false })
  const create = () => invoice(post({ provider:'qpay', amount:1, callback_url:'https://wrong.test' }))
  const res = await create()
  assert.equal(res.status, 200, state.calls.join(','))
  const data = await res.json()
  assert.deepEqual(data.qpay.banks, [{ name:'Bank', description:'', link:'bank://q?test=123+456' }])
  assert.equal(data.qpay.url, 'https://s.qpay.mn/test')
  assert.equal(state.body.amount, 100)
  assert.equal(state.body.sender_invoice_no, paymentId.replaceAll('-', ''))
  assert.equal(state.body.invoice_receiver_code, userId.replaceAll('-', ''))
  assert.equal(state.body.enable_expiry, true)
  assert.equal(state.body.allow_partial, false)
  assert.equal(state.tokens, 2)
  assert.deepEqual(await (await create()).json(), data)
  assert.equal(state.issued, 2)
  assert.equal((await invoice(post({ provider:'botxon' }))).status, 409)
  assert.equal((await status(post())).status, 200)
  assert.equal(state.calls.includes('/v2/payment/check'), false)
  const url = state.body.callback_url
  assert.ok(url.startsWith('https://shop.test/api/payments/qpay?'))
  assert.equal((await notify(url + 'x')).status, 401)
  assert.equal((await notify(url)).status, 200, state.calls.join(','))
  assert.ok(state.calls.includes('/v2/payment/' + receipt.payment_id))
  assert.equal((await notify(url)).status, 200)
  assert.equal(state.settlements, 1)
  assert.equal(state.tokens, 2)
})

test('Botxon builds QR from text, reuses the invoice and verifies payment even without a callback', async (t) => {
  const state = setup(t)
  delete process.env.APP_ORIGIN
  delete process.env.BOTXON_ENABLED
  assert.deepEqual(await methods().json(), { qpay:false, botxon:true, sandbox:false })
  process.env.APP_ORIGIN = 'https://shop.test'
  const res = await invoice(post({ provider:'botxon', amount:1 }))
  assert.equal(res.status, 200, state.calls.join(','))
  const preview = await res.json()
  assert.match(preview.botxon.image, /^iVBORw0KGgo/)
  assert.deepEqual(preview.botxon.banks, [{name:'Bank',description:'',link:'bank://q?qr=123'}])
  assert.equal(preview.botxon.url, 'https://s.qpay.mn/botxon')
  assert.deepEqual(await (await invoice(post({ provider:'botxon' }))).json(), preview)
  assert.equal(state.calls.filter((p) => p === '/api/gateway/v1/invoices').length, 1)
  assert.equal(state.payment.provider, 'botxon')
  assert.deepEqual(await (await status(post({provider:'qpay'}))).json(), {paid:false,failed:false})
  assert.equal(state.calls.at(-1), '/api/gateway/v1/invoices/botxon-1')
  assert.equal(state.tokens, 0)
  assert.equal((await invoice(post({provider:'qpay'}))).status, 409)
  state.botxonStatus = 'paid'
  assert.equal((await (await status(post())).json()).paid, true)
  assert.equal((await (await status(post())).json()).paid, true)
  assert.equal(state.settlements, 1)
})

test('Botxon releases rejected invoices and never replays a creation with an unknown outcome', async (t) => {
  const state = setup(t, { botxonError:429 })
  const create = () => invoice(post({provider:'botxon'}))
  assert.equal((await create()).status, 429)
  assert.equal(state.payment.status, 'failed')
  state.botxonError = null
  state.timeout = true
  assert.equal((await create()).status, 502)
  state.payment.created_at = '2020-01-01'
  assert.equal((await create()).status, 409)
  assert.equal(state.calls.filter((p) => p === '/api/gateway/v1/invoices').length, 2)
})

test('Botxon releases an invoice only after the matching status reports failure', async (t) => {
  const state = setup(t, { botxonStatus:'failed' })
  assert.equal((await invoice(post({provider:'botxon'}))).status, 200)
  assert.equal((await (await status(post())).json()).failed, true)
  assert.equal(state.payment.status, 'failed')
  assert.equal(state.settlements, 0)
  assert.equal((await invoice(post({provider:'qpay'}))).status, 200)
})

test('unknown and unowned orders cannot create invoices', async (t) => {
  const state = setup(t, { noOrder:true })
  assert.equal((await invoice(post({provider:'qpay'}))).status, 404)
  state.noOrder = false
  assert.equal((await invoice(post({provider:'other'}))).status, 400)
  assert.equal(state.payment, null)
})

test('missing merchant credentials disable only the affected option and never issue an invoice', async (t) => {
  const state = setup(t)
  delete process.env.QPAY_CLIENT_ID
  assert.deepEqual(await methods().json(), { qpay:false, botxon:true, sandbox:false })
  assert.equal((await invoice(post({provider:'qpay'}))).status, 503)
  delete process.env.BOTXON_WEBHOOK_SECRET
  assert.deepEqual(await methods().json(), { qpay:false, botxon:false, sandbox:false })
  assert.equal((await invoice(post({provider:'botxon'}))).status, 503)
  assert.equal(state.payment, null)
})

test('currency, amount, status and invoice mismatches never settle', async (t) => {
  const state = setup(t)
  const payment = { provider:'qpay', sandbox:false, amount:100, invoice_id:'invoice-id',
    callback_at:new Date().toISOString(), currency:'MNT', status:'pending' }
  for (const changes of [{payment_currency:'USD'}, {payment_amount:1}, {object_id:'another'}, {payment_id:null}]) {
    state.receipt = {...receipt, ...changes}
    await assert.rejects(confirmQpay({}, payment), /mismatch/)
  }
  state.receipt = {...receipt,payment_status:'PENDING'}
  assert.equal(await confirmQpay({}, payment), 'pending')
})

test('authorization retries only once, but an uncertain creation is never replayed', async (t) => {
  const state = setup(t, {authFail:true})
  const create = () => invoice(post({provider:'qpay'}))
  assert.equal((await create()).status, 502)
  assert.equal(state.tokens, 2)
  assert.equal(state.payment.status, 'failed')
  state.authFail = false
  state.timeout = true
  assert.equal((await create()).status, 502)
  assert.equal((await create()).status, 409)
  assert.equal(state.issued, 3)
})

test('concurrent invoices share a valid QPay token', async (t) => {
  const state = setup(t)
  await Promise.all([paymentId, userId].map((id) => issueQpay({id, order_id: orderId, amount:100}, userId)))
  assert.equal(state.tokens, 1)
})

test('sandbox confirms only a test receipt and is disabled in Vercel production', async (t) => {
  const state = setup(t)
  process.env.QPAY_ENV = 'sandbox'
  assert.equal((await invoice(post({provider:'qpay'}))).status, 200)
  assert.equal((await notify(state.body.callback_url)).status, 200)
  assert.equal(state.settlements, 0)
  assert.deepEqual(await (await status(post())).json(), {paid:false, sandboxConfirmed:true})
  process.env.VERCEL_ENV = 'production'
  assert.equal((await invoice(post({provider:'qpay'}))).status, 503)
  assert.equal((await methods().json()).qpay, false)
})

test('QPay cancellation calls the gateway before cancelling with the user session', async (t) => {
  const state = setup(t)
  assert.equal((await invoice(post({provider:'qpay'}))).status, 200)
  state.cancel = true
  assert.deepEqual(await (await cancel(post())).json(), {cancelled:true})
  assert.deepEqual(state.calls.slice(-2), ['/v2/invoice/invoice-id','/rest/v1/rpc/change_order_status'])
})
