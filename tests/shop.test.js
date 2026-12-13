import { Rect } from 'fabric'
import { constrain } from '../src/utils/artwork.js'
import { POST as webhook } from '../api/payments/webhook.js'
import { POST as invoice } from '../api/payments/invoice.js'
import { POST as status } from '../api/payments/status.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { existsSync } from 'node:fs'
import { verifySignature, issueInvoice, reconcile } from '../server/gateway.js'
import { removeEdgeColor } from '../src/utils/artwork.js'
import { getMockupImage, getPrintArea } from '../src/utils/mockups.js'
import { palette } from '../src/data/products.js'
test('all supported print sides have a real asset and a safe print area', () => {
  for (const [type, keys] of Object.entries(palette))
    for (const key of keys)
      for (const side of ['front', 'back']) {
        assert.ok(existsSync('public' + getMockupImage(type, side, key)))
        const area = getPrintArea(type, side)
        assert.ok(area.x + area.width <= 600 && area.y + area.height <= 700)
      }
})
test('cutout preserves enclosed white areas', () => {
  const data = new Uint8ClampedArray(100).fill(255)
  for (const p of [6, 7, 8, 11, 13, 16, 17, 18]) data[p * 4] = 0
  assert.ok(removeEdgeColor(data, 5, 5))
  assert.equal(data[3], 0)
  assert.equal(data[51], 255)
  assert.equal(data[27], 255)
})
test('webhook requires a signature for the exact bytes', () => {
  const raw = Buffer.from('{"invoice_id":"x"}')
  const header = 'sha256=' + createHmac('sha256', 'test').update(raw).digest('hex')
  assert.ok(verifySignature(raw, header, 'test'))
  assert.ok(!verifySignature(Buffer.concat([raw, Buffer.from(' ')]), header, 'test'))
  assert.ok(!verifySignature(raw, undefined, 'test'))
})
test('mock gateway binds status and amount to stored invoice', async (t) => {
  process.env.BOTXON_GATEWAY_URL = 'https://example.test'
  process.env.APP_ORIGIN = 'https://shop.example.test'
  process.env.BOTXON_GATEWAY_KEY = 'test'
  const payment = { id: 'key', order_id: 'o', amount: 123, currency: 'MNT' }
  const receipt = {
    ...payment,
    invoice_id: 'i',
    checkout_url: 'https://pay.example.test/',
    status: 'paid',
  }
  t.mock.method(globalThis, 'fetch', async (_, config) => {
    if (config.method === 'POST') assert.equal(config.headers['Idempotency-Key'], 'key')
    return Response.json(receipt)
  })
  Object.assign(payment, await issueInvoice(payment))
  const db = {
    rpc: async (name) => {
      assert.equal(name, 'settle_payment')
      return { error: null }
    },
  }
  assert.equal(await reconcile(db, payment), true)
  receipt.amount = 1
  await assert.rejects(reconcile(db, payment), /mismatch/)
})
test('transformed Fabric objects stay inside the active print area', () => {
  for (const type of Object.keys(palette))
    for (const side of ['front', 'back']) {
      const area = getPrintArea(type, side)
      const object = new Rect({
        width: 280,
        height: 310,
        angle: 43,
        originX: 'center',
        originY: 'center',
        left: -300,
        top: 800,
      })
      constrain(object, area)
      const box = object.getBoundingRect()
      assert.ok(box.left >= area.x - 0.001 && box.top >= area.y - 0.001)
      assert.ok(
        box.left + box.width <= area.x + area.width + 0.001 &&
          box.top + box.height <= area.y + area.height + 0.001,
      )
    }
})
test('payment handlers fail closed and only reconcile signed, confirmed receipts', async (t) => {
  const post = (headers) =>
    new Request('https://shop.example.test/api/payments/webhook', {
      method: 'POST',
      body: '{"invoice_id":"i"}',
      headers,
    })
  process.env.BOTXON_ENABLED = 'false'
  assert.equal((await invoice(post())).status, 503)
  Object.assign(process.env, {
    BOTXON_ENABLED: 'true',
    VITE_SUPABASE_URL: 'https://db.example.test',
    SUPABASE_SERVICE_ROLE_KEY: 'fake',
    BOTXON_WEBHOOK_SECRET: 'test',
    BOTXON_GATEWAY_KEY: 'fake',
    APP_ORIGIN: 'https://shop.example.test',
    BOTXON_GATEWAY_URL: 'https://gateway.example.test',
  })
  const calls = []
  const payment = { invoice_id: 'i', order_id: 'o', amount: 120, currency: 'MNT' }
  t.mock.method(globalThis, 'fetch', async (input) => {
    const url = new URL(input.url || input)
    calls.push(url.pathname)
    if (url.pathname === '/rest/v1/payments') return Response.json({ ...payment, status: 'pending' })
    if (url.pathname === '/invoices/i') return Response.json({ ...payment, status: 'paid' })
    if (url.pathname === '/rest/v1/rpc/settle_payment') return Response.json(true)
    throw new Error('Unexpected call')
  })
  assert.equal((await webhook(post())).status, 401)
  assert.equal((await invoice(post())).status, 401)
  assert.equal((await status(post())).status, 401)
  assert.deepEqual(calls, [])
  const signature = createHmac('sha256', 'test')
    .update(await post().text())
    .digest('hex')
  const result = await webhook(post({ 'x-botxon-signature': 'sha256=' + signature }))
  assert.equal(result.status, 200)
  assert.deepEqual(calls, ['/rest/v1/payments', '/invoices/i', '/rest/v1/rpc/settle_payment'])
})
