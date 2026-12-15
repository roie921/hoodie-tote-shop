import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GET as methods, POST as invoice } from '../api/payments/invoice.js'
import { POST as status } from '../api/payments/status.js'

const userId = 'd113ea2f-866c-4f69-a794-084bac86525d'
const orderId = '7a8314ba-7de3-45a8-b599-b0ff17fc7ddb'
const paymentId = '99050ba8-2ae8-41c4-97b9-d6f082658a39'
const post = (body) => new Request('https://shop.test/api/payments/invoice', {
  method: 'POST', headers: { Authorization: 'Bearer user-jwt' }, body: JSON.stringify({ orderId, ...body }),
})

function setup(t, options = {}) {
  Object.assign(process.env, {
    VITE_SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'service',
    BOTXON_ENABLED: 'true',
    BOTXON_GATEWAY_URL: 'https://botxon.chat', BOTXON_GATEWAY_KEY: 'gateway',
    BOTXON_WEBHOOK_SECRET: 'hook',
  })
  const state = { calls: [], payment: null, settlements: 0, ...options }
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
        return json(state.payment && state.payment.status !== 'failed' ? [state.payment] : [])
      }
      if (path === '/rest/v1/rpc/settle_payment') {
        assert.deepEqual(body, { invoice: 'botxon-1', expected_order: orderId, paid_amount: 100, paid_currency: 'MNT' })
        state.payment.status = 'paid'
        state.settlements++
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
        urls: [{ name:'Bank',link:'bank://q?qr=123',logo:'https://qpay.mn/q/logo/example.png' },
          {name:'Unsafe',link:'javascript://bad'}] })
    }
    if (u.host === 'botxon.chat' && path === '/api/gateway/v1/invoices/botxon-1') {
      assert.equal(init.method, 'GET')
      assert.equal(headers.get('authorization'), 'Bearer gateway')
      return json({ id:'botxon-1', status:state.botxonStatus || 'pending', amount:100, orderRef:orderId })
    }
    throw new Error('Unexpected payment host')
  })
  return state
}

test('Botxon builds QR from text, reuses the invoice and verifies payment even without a callback', async (t) => {
  const state = setup(t)
  delete process.env.BOTXON_ENABLED
  assert.deepEqual(await methods().json(), { botxon:true })
  const res = await invoice(post({amount:1}))
  assert.equal(res.status, 200, state.calls.join(','))
  const preview = await res.json()
  assert.equal(preview.amount, 100)
  assert.match(preview.botxon.image, /^iVBORw0KGgo/)
  assert.deepEqual(preview.botxon.banks, [{name:'Bank',description:'',link:'bank://q?qr=123',logo:'https://qpay.mn/q/logo/example.png'}])
  assert.equal(preview.botxon.url, 'https://s.qpay.mn/botxon')
  assert.deepEqual(await (await invoice(post({ provider:'botxon' }))).json(), preview)
  assert.equal(state.calls.filter((p) => p === '/api/gateway/v1/invoices').length, 1)
  assert.equal(state.payment.provider, 'botxon')
  assert.deepEqual(await (await status(post())).json(), {paid:false,failed:false})
  assert.equal(state.calls.at(-1), '/api/gateway/v1/invoices/botxon-1')
  assert.equal((await invoice(post({provider:'unsupported'}))).status, 400)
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
  assert.equal((await invoice(post())).status, 200)
})

test('unknown and unowned orders cannot create invoices', async (t) => {
  const state = setup(t, { noOrder:true })
  assert.equal((await invoice(post())).status, 404)
  state.noOrder = false
  assert.equal((await invoice(post({provider:'other'}))).status, 400)
  assert.equal(state.payment, null)
})

test('Botxon fails closed if credentials are missing or the configured host is wrong', async (t) => {
  const state = setup(t)
  process.env.BOTXON_GATEWAY_URL = 'https://unexpected.test'
  assert.deepEqual(await methods().json(), { botxon:false })
  assert.equal((await invoice(post())).status, 503)
  process.env.BOTXON_GATEWAY_URL = 'https://botxon.chat'
  delete process.env.BOTXON_WEBHOOK_SECRET
  assert.equal((await invoice(post())).status, 503)
  assert.equal(state.payment, null)
  assert.deepEqual(state.calls, [])
})
