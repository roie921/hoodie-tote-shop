import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { JSDOM } from 'jsdom'
import { createServer } from 'vite'
import { createElement as h, act } from 'react'
import { paymentBanks } from '../src/data/paymentBanks.js'

async function setup(t, project) {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' })
  const { window } = dom
  Object.assign(globalThis, {
    window,
    document: window.document,
    sessionStorage: window.sessionStorage,
    localStorage: window.localStorage,
    FileReader: window.FileReader,
    IS_REACT_ACT_ENVIRONMENT: true,
  })
  window.scrollTo = () => {}
  const { createRoot } = await import('react-dom/client')
  const { MemoryRouter } = await import('react-router-dom')
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(`https://${project}.test`),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify('public-test'),
    },
  })
  const root = createRoot(document.getElementById('root'))
  const { supabase } = await server.ssrLoadModule('/src/lib/supabaseClient.js')
  t.after(async () => {
    await act(() => root.unmount())
    await supabase.auth.dispose()
    await server.close()
    window.close()
  })
  const load = (file) => server.ssrLoadModule('/src/' + file)
  return { root, load, supabase, MemoryRouter }
}

test('only a payable order links to its own payment page without creating invoices on the list', async (t) => {
  const { root, load, supabase, MemoryRouter } = await setup(t, 'orders')
  const { default: Orders } = await load('pages/Orders.jsx')
  const { Preferences } = await load('context/Preferences.jsx')
  const { AuthContext } = await load('hooks/store.js')
  const order = {
    id: 'new-order',
    request_id: 'request',
    created_at: '2026-01-01',
    status: 'pending',
    total_price: 1000,
    order_items: [],
  }
  const rows = [
    { ...order, id: 'legacy', request_id: null },
    { ...order, id: 'paid', status: 'processing', paid_at: '2026-01-02' },
    { ...order, id: 'empty', total_price: 0 },
    order,
  ]
  const query = {
    select: () => query,
    order: () => query,
    eq: () => query,
    abortSignal: async () => ({ data: rows }),
  }
  t.mock.method(supabase, 'from', () => query)
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.error())
  const auth = { value: { user: { id: 'buyer' } } }
  await act(async () => {
    root.render(h(MemoryRouter, null, h(Preferences, null, h(AuthContext.Provider, auth, h(Orders)))))
  })
  const links = document.querySelectorAll('article a[href$="/payment"]')
  assert.equal(links.length, 1)
  assert.equal(links[0].getAttribute('href'), '/orders/new-order/payment')
  assert.equal(fetch.mock.callCount(), 0)
})

test('customer orders fold on confirmation and keep their own open state across refreshes', async (t) => {
  const { root, load, supabase, MemoryRouter } = await setup(t, 'order-summary')
  const { default: Orders } = await load('pages/Orders.jsx')
  const { Preferences } = await load('context/Preferences.jsx')
  const { AuthContext } = await load('hooks/store.js')
  const order = {
    id: '12345678-order', request_id: 'request', created_at: '2026-12-15', status: 'pending',
    total_price: 100, order_items: [], note: 'Front print', phone: '12345678',
  }
  const completed = { ...order, id: '87654321-order', paid_at: '2026-12-15', status: 'completed' }
  const query = {
    select: () => query, order: () => query, eq: () => query,
    abortSignal: async () => ({ data: [{ ...order }, { ...completed }] }),
  }
  t.mock.method(supabase, 'from', () => query)
  const auth = { value: { user: { id: 'buyer' } } }
  await act(async () => root.render(
    h(MemoryRouter, null, h(Preferences, null, h(AuthContext.Provider, auth, h(Orders)))),
  ))
  const [first, second] = document.querySelectorAll('article')
  assert.equal(first.querySelector('details'), null)
  assert.ok(first.querySelector('a[href$="/payment"]'))
  assert.equal(second.querySelector('details').open, false)
  assert.match(second.querySelector('summary').textContent, /Дууссан/)
  const refresh = () => act(async () => document.querySelector('main button[aria-label="Шинэчлэх"]').click())
  Object.assign(order, { status: 'processing', paid_at: '2026-12-15' })
  await refresh()
  const summary = first.querySelector('summary')
  assert.equal(first.querySelector('details').open, false)
  assert.equal(first.querySelector('a[href$="/payment"]'), null)
  assert.match(summary.textContent, /#12345678/)
  assert.equal(summary.querySelector('time').dateTime, order.created_at)
  assert.match(summary.textContent, /Бэлтгэж байна/)
  assert.match(summary.textContent, /100₮/)
  assert.doesNotMatch(summary.textContent, /Front print/)
  await act(async () => summary.click())
  assert.equal(first.querySelector('details').open, true)
  assert.match(first.querySelector('details').textContent, /Front print/)
  assert.equal(second.querySelector('details').open, false)
  await refresh()
  assert.equal(first.querySelector('details').open, true)
  await act(async () => first.querySelector('summary').click())
  assert.equal(first.querySelector('details').open, false)
})

test('opening the payment route again verifies payment on return from a banking app', async (t) => {
  const { root, load, supabase, MemoryRouter } = await setup(t, 'botxon')
  const { Routes, Route } = await import('react-router-dom')
  const { default: Payment } = await load('pages/Payment.jsx')
  const { Preferences } = await load('context/Preferences.jsx')
  const { AuthContext } = await load('hooks/store.js')
  t.mock.method(supabase.auth, 'getSession', async () => ({data:{session:{access_token:'user'}}}))
  Object.defineProperty(document, 'hidden', {value:false})
  const request = t.mock.method(globalThis, 'fetch', async (path, options) => {
    assert.deepEqual(JSON.parse(options.body), {orderId:'order'})
    if (path.endsWith('/invoice')) return Response.json({amount:100,
      botxon:{image:'iVBORw0KGgo=',url:'https://s.qpay.mn/link',banks:[{link:'most://q?data=42'}]}})
    assert.equal(path, '/api/payments/status')
    return Response.json({paid:true})
  })
  const auth = {value:{user:{id:'buyer'}}}
  await act(async () => root.render(h(MemoryRouter,{initialEntries:['/orders/order/payment']},
    h(Preferences,null,h(AuthContext.Provider,auth,h(Routes,null,
      h(Route,{path:'/orders/:orderId/payment',element:h(Payment)})))))))
  assert.match(document.querySelector('main img').alt,/QPay QR/)
  assert.equal(document.querySelector('.bank-apps'), null)
  assert.ok(document.querySelector('.payment-content.qr-only'))
  assert.equal(document.querySelector('main a.btn').href,'https://s.qpay.mn/link')
  await act(async () => window.dispatchEvent(new window.Event('focus')))
  assert.equal(request.mock.callCount(),2)
  assert.equal(document.querySelector('main img'), null)
  assert.match(document.querySelector('main').textContent,/Төлбөр амжилттай/)
  await act(async () => window.dispatchEvent(new window.Event('focus')))
  assert.equal(request.mock.callCount(),2)
})

async function openGuestProduct(t, project, overrides = {}) {
  const { root, load, MemoryRouter } = await setup(t, project)
  const { default: App } = await load('App.jsx')
  const { Preferences } = await load('context/Preferences.jsx')
  const { CartProvider } = await load('context/CartContext.jsx')
  const { DesignProvider } = await load('context/DesignContext.jsx')
  const { AuthContext, ProductContext } = await load('hooks/store.js')
  const product = {
    id: 'test',
    category: 'hoodie',
    name: 'AG',
    description: 'Test',
    price: 100,
    colors: [{ id: 'black', hex: '#111', name: 'Black' }],
    variants: [{ id: 'abc', color_key: 'black', size: 'S', stock_quantity: 2 }],
    ...overrides,
  }
  const providers = [
    [MemoryRouter, { initialEntries: ['/products/test'] }],
    [Preferences, {}],
    [AuthContext.Provider, { value: { user: null, loading: false } }],
    [ProductContext.Provider, { value: { getProductById: () => product, products: [product] } }],
    [CartProvider, {}],
    [DesignProvider, {}],
  ]
  await act(async () =>
    root.render(providers.reduceRight((child, [provider, props]) => h(provider, props, child), h(App))),
  )
  const find = (label) =>
    Array.from(document.querySelectorAll('button,a')).find(
      (n) => n.getAttribute('aria-label') === label || n.textContent.trim() === label,
    )
  const click = async (label) => {
    const target = find(label)
    assert.ok(target, 'Missing ' + label)
    await act(() => target.click())
  }
  return { find, click }
}

function mockCartDialog() {
  const dialog = document.querySelector('dialog.cart-confirm')
  dialog.showModal = () => { dialog.open = true }
  dialog.close = () => {
    dialog.open = false
    dialog.dispatchEvent(new window.Event('close'))
  }
  return dialog
}

test('adding the same selection requires confirmation and merges only after approval', async (t) => {
  const { click, find } = await openGuestProduct(t, 'repeat', {
    variants: [
      { id: 'small', color_key: 'black', size: 'S', stock_quantity: 2 },
      { id: 'medium', color_key: 'black', size: 'M', stock_quantity: 4 },
    ],
  })
  const dialog = mockCartDialog()
  const items = () => JSON.parse(sessionStorage.getItem('ag.cart.v2')).items
  await click('Сагсанд нэмэх')
  assert.equal(dialog.open, false)
  assert.match(document.querySelector('.cart-feedback [role="status"]').textContent, /Сагсанд нэмлээ.*Black · M × 1/)
  assert.ok(find('Сагс 1'))
  await click('Нэмэх')
  await click('Сагсанд нэмэх')
  assert.equal(dialog.open, true)
  assert.match(dialog.textContent, /1 → 3 ш/)
  assert.equal(document.querySelector('.cart-feedback'), null)
  assert.equal(items()[0].quantity, 1)
  await click('Болих')
  assert.equal(dialog.open, false)
  assert.equal(items()[0].quantity, 1)
  await click('English')
  await click('Add to cart')
  assert.match(dialog.textContent, /already in your cart/)
  await click('Add again')
  assert.equal(dialog.open, false)
  assert.ok(find('Cart 3'))
  assert.deepEqual(items().map((i) => [i.size, i.quantity]), [['M', 3]])
  assert.ok(find('Increase').disabled)
  await click('S')
  await click('Add to cart')
  assert.equal(dialog.open, false)
  assert.deepEqual(items().map((i) => [i.size, i.quantity]), [['M', 3], ['S', 2]])
  await click('View cart →')
  await click('Remove · AG')
  assert.match(document.querySelector('.cart-feedback').textContent, /Removed from cart.*M × 3/)
  await click('Remove · AG')
  assert.match(document.querySelector('.cart-feedback').textContent, /Removed from cart.*S × 2/)
  await click('Close')
  assert.equal(document.querySelector('.cart-feedback'), null)
  assert.equal(items().length, 0)
})

test('custom prints match both sides and cancellation leaves the editor draft alone', async (t) => {
  const { root, load, MemoryRouter } = await setup(t, 'printed')
  const { default: AddToCartButton } = await load('components/AddToCartButton.jsx')
  const { Preferences } = await load('context/Preferences.jsx')
  const { CartProvider } = await load('context/CartContext.jsx')
  const { AuthContext, ProductContext } = await load('hooks/store.js')
  const variant = { id: 'bag-black', color_key: 'black', size: null, stock_quantity: 8 }
  const color = { id: 'black', name: 'Хар' }
  const product = { id: 'bag', category: 'tote', name: 'AG', price: 100, colors: [color], variants: [variant] }
  const options = { variant, color, colorId: color.id, quantity: 1, stock: 8 }
  const onAdded = t.mock.fn()
  let images = { front: null, back: 'a.png' }
  const button = h(AddToCartButton, { product, options, onAdded, getDesign: () => ({ images }) })
  const providers = [[MemoryRouter, {}], [Preferences, {}],
    [AuthContext.Provider, { value: { user: { id: 'buyer' } } }],
    [ProductContext.Provider, { value: { products: [product] } }], [CartProvider, {}]]
  await act(async () => root.render(providers.reduceRight((child, [p, props]) => h(p, props, child), button)))
  const dialog = mockCartDialog()
  const add = () => act(async () => document.querySelector('button').click())
  await add()
  images = { front: null, back: 'b.png' }
  await add()
  images = { front: null, back: 'a.png' }
  await add()
  assert.ok(dialog.open)
  assert.equal(dialog.querySelector('img:last-child').getAttribute('src'), 'a.png')
  await act(async () => dialog.close())
  assert.equal(onAdded.mock.callCount(), 2)
  await add()
  await act(async () => dialog.querySelector('.primary').click())
  images = { front: 'front.png', back: 'a.png' }
  await add()
  assert.equal(dialog.open, false)
  assert.equal(onAdded.mock.callCount(), 4)
  const cart = JSON.parse(sessionStorage.getItem('ag.cart.v2'))
  assert.deepEqual(cart.items.map((i) => i.quantity), [2, 1, 1])
  assert.equal(cart.items[2].designImages.front, 'front.png')
})

test('guest can switch preferences, choose an in-stock variant and reach the sign-in guard', async (t) => {
  const { find, click } = await openGuestProduct(t, 'guest')
  assert.equal(document.documentElement.lang, 'mn')
  assert.ok(document.querySelector('footer a[href="/login"]'))
  assert.ok(document.querySelector('footer a[href="/register"]'))
  assert.ok(find('M').disabled)
  assert.equal(find('S').getAttribute('aria-pressed'), 'true')
  await click('English')
  await click('Dark mode')
  assert.equal(document.documentElement.lang, 'en')
  assert.ok(document.documentElement.classList.contains('dark'))
  await click('Increase')
  assert.ok(find('Increase').disabled)
  await click('Add to cart')
  assert.equal(JSON.parse(sessionStorage.getItem('ag.cart.v2')).items[0].variantId, 'abc')
  await click('Cart 2')
  assert.ok(document.querySelector('button.trash[aria-label="Remove · AG"] svg'))
  assert.match(document.body.textContent, /200₮/)
  await click('Decrease')
  assert.match(document.body.textContent, /100₮/)
  await click('Checkout →')
  assert.equal(document.querySelector('h1').textContent, 'Sign in')
})

test('confirming cancellation removes the order from active orders and history', async (t) => {
  const { root, load, supabase, MemoryRouter } = await setup(t, 'cancel')
  const { default: Orders } = await load('pages/Orders.jsx')
  const { Preferences } = await load('context/Preferences.jsx')
  const { AuthContext } = await load('hooks/store.js')
  const order = {
    id: 'ref12345', request_id: 'test', created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 1200000).toISOString(),
    status: 'pending', total_price: 500, order_items: [
      { id: 'line', product_name: 'Классик худи', quantity: 1, unit_price: 500 },
    ],
  }
  const query = { select: () => query, order: () => query, eq: () => query, abortSignal: async () => ({data: [{...order}]}) }
  t.mock.method(supabase, 'from', () => query)
  const rpc = t.mock.method(supabase, 'rpc', async () => {
    order.status = 'cancelled'
    return { data: true }
  })
  await act(async () => root.render(h(MemoryRouter, null, h(Preferences, null,
    h(AuthContext.Provider, {value: {user: {id: 'owner'}}}, h(Orders))))))
  const click = async (name) => act(async () => [...document.querySelectorAll('button')].find((button) => button.textContent === name).click())
  assert.match(document.body.textContent, /Малгайтай цамц/)
  assert.match(document.body.textContent, /Төлбөр хийх хугацаа/)
  await act(async () => document.querySelector('button.trash').click())
  assert.equal(rpc.mock.callCount(), 0)
  await click('Тийм, цуцлах')
  assert.deepEqual(rpc.mock.calls[0].arguments, ['change_order_status', { order_key: order.id, next_status: 'cancelled' }])
  assert.doesNotMatch(document.body.textContent, /QPay/)
  assert.equal(document.querySelector('button.trash'), null)
  await click('Явагдаж буй')
  assert.equal(document.querySelector('article'), null)
  await click('Түүх')
  assert.equal(document.querySelector('article'), null)
  assert.match(document.body.textContent, /цуцалж устгалаа/)
})

test('profile updates only the signed-in customer, with contact links and guest-only auth links', async (t) => {
  const { root, load, supabase, MemoryRouter } = await setup(t, 'account')
  const { default: Profile } = await load('pages/Profile.jsx')
  const { default: Footer } = await load('components/Footer.jsx')
  const { Preferences } = await load('context/Preferences.jsx')
  const { AuthContext } = await load('hooks/store.js')
  const auth = { user: { id: 'buyer', email: 'buyer@example.test' },
    profile: { full_name: 'Test', phone: '12345678' }, refreshProfile: t.mock.fn() }
  const query = { update: t.mock.fn(() => query), eq: t.mock.fn(() => query),
    select: () => query, single: async () => ({ error: null }) }
  t.mock.method(supabase, 'from', () => query)
  t.mock.property(globalThis, 'FormData', window.FormData)
  await act(async () => root.render(h(MemoryRouter, {initialEntries:['/profile']}, h(Preferences, null,
    h(AuthContext.Provider, { value: auth }, h(Profile), h(Footer))))))
  const hrefs = [...document.querySelectorAll('footer a')].map((el) => el.getAttribute('href'))
  assert.ok(hrefs.includes('mailto:a.goyol@yahoo.com'))
  assert.ok(hrefs.includes('tel:+97694294991'))
  assert.ok(hrefs.includes('https://www.facebook.com/profile.php?id=100048856008861'))
  assert.ok(!hrefs.includes('/login') && !hrefs.includes('/register'))
  assert.ok(document.querySelector('a[href="/profile/designs"]'))
  document.querySelector('input[name="name"]').value = 'Updated'
  await act(async () => document.querySelector('form').requestSubmit())
  assert.deepEqual(query.update.mock.calls[0].arguments, [{full_name:'Updated', phone:'12345678'}])
  assert.deepEqual(query.eq.mock.calls[0].arguments, ['id','buyer'])
  assert.equal(auth.refreshProfile.mock.callCount(), 1)
})

test('saved layers are restored only from private draft paths with editable image transforms', async (t) => {
  const { load, supabase } = await setup(t, 'drafts')
  const { restoreDesign } = await load('utils/savedDesigns.js')
  const paths = []
  t.mock.method(supabase.storage, 'from', () => ({download:async (path) => {
    paths.push(path)
    return {data: new window.Blob(['test'], {type:'image/png'})}
  }}))
  const result = await restoreDesign('buyer', {id:'draft', design_json: {front:[
    {left:120,top:180,angle:35,scaleX:1,scaleY:1,type:'untrusted',src:'https://example.test/image.png'}
  ]}})
  assert.deepEqual(paths, ['buyer/drafts/draft/front.png','buyer/drafts/draft/front-0.png'])
  assert.match(result.images.front, /^data:image\/png;base64,/)
  assert.equal(result.json.front.objects[0].type,'Image')
  assert.equal(result.json.front.objects[0].angle,35)
  assert.match(result.json.front.objects[0].src, /^data:image\/png;base64,/)
})

test('admin advances a paid order and filters low stock', async (t) => {
  const { root, load, supabase, MemoryRouter } = await setup(t, 'manage')
  const { default: Orders } = await load('pages/Orders.jsx')
  const { default: Products } = await load('pages/AdminProducts.jsx')
  const { Preferences } = await load('context/Preferences.jsx')
  const { ProductContext, AuthContext } = await load('hooks/store.js')
  const order = { id:'order321', created_at:'2026-06-01', paid_at:'2026-06-01', status:'processing',
    total_price:1000, order_items:[], recipient_name:'Buyer', note:'Front print', phone:'12345678' }
  const products = [2,6].map((n) => ({ id:String(n), name:'Sample '+n, slug:'test-'+n, price:100,
    categories: {slug:'tote'}, is_active:true,
    product_variants:[{id:'v'+n, color_name:'Хар',color_key:'black',stock_quantity:n,is_active:true}] }))
  const data = { orders:[order], products, categories:[] }
  t.mock.method(supabase,'from',(table) => {
    const query = {select:()=>query, order:()=>query, abortSignal:async () => ({data:data[table]})}
    return query
  })
  t.mock.method(supabase, 'rpc', async (name, params) => {
    if (name === 'order_artwork') return {data:[]}
    assert.deepEqual(params,{order_key:order.id,next_status:'completed'})
    order.status=params.next_status
    return {data:true}
  })
  t.mock.method(window,'confirm',()=>true)
  const render = (Page) => act(async () => root.render(
    h(MemoryRouter, null, h(Preferences,null,h(ProductContext.Provider,{value:{}},
      h(AuthContext.Provider, {value:{user:{id:'manager'},isAdmin:true}}, h(Page, {admin:true})))))))
  await render(Orders)
  assert.doesNotMatch(document.body.textContent, /QPay/)
  assert.doesNotMatch(document.body.textContent, /Хүргэлт/)
  assert.match(document.body.textContent, /Front print/)
  assert.equal(document.querySelectorAll('.order-progress li').length, 3)
  await act(async () => document.querySelector('article .btn.primary').click())
  assert.equal(order.status, 'completed')
  assert.equal(document.querySelector('article .btn.primary'), null)
  await render(Products)
  assert.equal(document.querySelectorAll('article').length, 2)
  await act(async () => document.querySelector('button.metric').click())
  assert.equal(document.querySelectorAll('article').length, 1)
  assert.match(document.querySelector('article').textContent,/Sample 2/)
})

test('a saved design stores previews and editable layers separately and cleans up failed uploads', async (t) => {
  const { load, supabase } = await setup(t, 'save')
  const { persistDesign } = await load('utils/savedDesigns.js')
  const paths = []
  const png = new window.Blob(['png'], {type:'image/png'})
  t.mock.method(window.HTMLCanvasElement.prototype, 'getContext', () => ({ drawImage: () => {} }))
  t.mock.method(window.HTMLCanvasElement.prototype, 'toBlob', (done) => done(png))
  const layer = { getElement: () => ({}), width: 400, height: 300, left: 340, top: 220, angle: 30,
    getScaledWidth: () => 80, getScaledHeight: () => 60 }
  const canvases = { front: { getObjects: () => [layer] }, back: { getObjects: () => [layer,layer] } }
  const images = { front: 'data:image/png;base64,dGVzdA==', back: 'data:image/png;base64,dGVzdA==' }
  const remove = t.mock.fn()
  const storage = {upload: async (path) => { paths.push(path); return {} }, remove}
  t.mock.method(supabase.storage, 'from', () => storage)
  const insert = t.mock.fn(async () => ({}))
  t.mock.method(supabase, 'from', () => ({insert}))
  const save = () => persistDesign('buyer','product',{colorId:'black',size:'M'},images,canvases)
  await save()
  const [row] = insert.mock.calls[0].arguments
  assert.equal(paths.length, 5)
  assert.equal(row.front_image_path, 'buyer/drafts/' + row.id + '/front.png')
  assert.equal(row.design_json.back.length, 2)
  assert.equal(row.design_json.front[0].scaleX, 0.2)
  assert.equal(row.design_json.color, 'black')
  assert.equal(remove.mock.callCount(), 0)
  insert.mock.mockImplementation(async () => ({error: new Error('Insert failed')}))
  await assert.rejects(save(), /Insert failed/)
  assert.deepEqual(remove.mock.calls[0].arguments[0], paths.slice(5))
})

test('saved previews use a changeable sample color for orphaned prints and honor stored colors', async (t) => {
  const { root, load } = await setup(t, 'preview')
  const { default: DesignCard } = await load('components/DesignCard.jsx')
  const { Preferences } = await load('context/Preferences.jsx')
  const row = {
    products: { name:'Малгайтай цамц', categories:{slug:'hoodie'} }, order_items:[],
    design_json:{format:'png'}, front:'front.png', back:'back.png', updated_at:'2026-12-15',
  }
  const render = (data) => act(async () => root.render(h(Preferences,null,h(DesignCard,{row:data}))))
  await render(row)
  const sources = () => [...document.querySelectorAll('.design-tile img')].map((i) => i.getAttribute('src'))
  assert.deepEqual(sources(), ['/images/shop/hoodie-gray-front.webp','front.png','/images/shop/hoodie-gray-back.webp','back.png'])
  await act(async () => document.querySelector('[aria-label="Хар"]').click())
  assert.equal(sources()[2],'/images/shop/hoodie-black-back.webp')
  const dialog = document.querySelector('dialog')
  dialog.showModal = () => { dialog.open = true }
  await act(async () => document.querySelector('.design-tile').click())
  assert.ok(dialog.open)
  assert.equal(dialog.querySelector('.print-detail img').getAttribute('src'),'front.png')
  await act(async () => dialog.querySelectorAll('.chip')[1].click())
  assert.equal(dialog.querySelector('.print-detail img').getAttribute('src'),'back.png')
  await render({...row, products:null, design_json:{format:'png',category:'tote',color:'burgundy'}})
  assert.equal(sources()[0],'/images/shop/tote-burgundy.webp')
  assert.equal(document.querySelector('.swatch'),null)
})

test('payment apps follow the requested order and only use distinct links from the invoice', () => {
  const schemes = ['most', 'socialpay-payment', 'mbank', 'khanbank', 'toki', 'monpay', 'tdbbankv2',
    'tdbwallet', 'statebankmongolia', 'statebank', 'xacbank', 'digipay', 'mbank']
  const links = schemes.map((scheme, i) => ({ link: scheme + '://q?ref=' + i }))
  links[1].description = 'Голомт банк'
  const apps = paymentBanks(links)
  assert.deepEqual(apps.map((b) => b.mn), ['Хас банк', 'Төрийн банк', 'ХХБ (TDB)', 'MonPay',
    'Toki', 'Хаан банк', 'SocialPay', 'М банк'])
  assert.equal(apps[1].link, links[8].link)
  assert.equal(apps[6].showGolomt, true)
  assert.equal(apps[6].link, links[1].link)
  const separate = paymentBanks([...links, {link:'golomt://q?ref=abc+123'}])
  assert.deepEqual(separate.map((b) => b.en), ['XacBank', 'State Bank', 'TDB', 'MonPay',
    'Toki', 'Golomt Bank', 'Khan Bank', 'SocialPay', 'M Bank'])
  assert.equal(separate[5].link, 'golomt://q?ref=abc+123')
  assert.equal(separate[7].showGolomt, false)
  assert.deepEqual(paymentBanks([{link:'most://q?ref=1'}, {link:'tdbwallet://q?ref=2'}]), [])
  assert.deepEqual(paymentBanks([null, {link: 2}, {link:'mbank://'}]), [])
  assert.deepEqual(paymentBanks(null), [])
})

test('checkout passes the new ID to automatic QR and bank links without a provider selector', async (t) => {
  const { root, load, supabase, MemoryRouter } = await setup(t, 'checkout')
  const { default: Checkout } = await load('pages/Checkout.jsx')
  const { Preferences } = await load('context/Preferences.jsx')
  const { AuthContext, ProductContext, CartContext } = await load('hooks/store.js')
  const auth = {user:{id:'test'},profile:{full_name:'Test',phone:'12345678'}}
  const cart = { valid:true, items:[{id:'item',variantId:'variant',price:20,quantity:1}], totalPrice:20, clear:t.mock.fn() }
  const rpc = t.mock.method(supabase,'rpc',async () => ({data:'new-order',error:null}))
  t.mock.property(globalThis,'FormData',window.FormData)
  const { Routes, Route } = await import('react-router-dom')
  const { default: Payment } = await load('pages/Payment.jsx')
  t.mock.method(supabase.auth, 'getSession', async () => ({data:{session:{access_token:'user'}}}))
  const invoice = t.mock.method(globalThis,'fetch',async (path, options) => {
    assert.equal(path,'/api/payments/invoice')
    assert.deepEqual(JSON.parse(options.body),{orderId:'new-order'})
    return Response.json({amount:20,botxon:{image:'iVBORw0KGgo=',url:'https://s.qpay.mn/123',
      banks:[{name:'Khan bank',link:'khanbank://q?data=123+abc',logo:'https://qpay.mn/q/logo/khan.png'},
        {name:'M bank',link:'mbank://q?data=123',logo:'https://qpay.mn/q/logo/m.png'},
        {name:'Social Pay',description:'Голомт банк',link:'socialpay-payment://q?data=456'},
        {name:'Khan bank',link:'khanbank://q?data=duplicate'},
        {name:'More',link:'more://q?tx=42'}]}})
  })
  const routes = h(Routes,null,h(Route,{path:'/',element:h(Checkout)}),
    h(Route,{path:'/orders/:orderId/payment',element:h(Payment)}))
  const providers = [[MemoryRouter,{}],[Preferences,{}],[AuthContext.Provider,{value:auth}],
    [ProductContext.Provider,{value:{refreshProducts:t.mock.fn()}}],[CartContext.Provider,{value:cart}]]
  await act(async () => root.render(providers.reduceRight((child,[provider,props]) => h(provider,props,child),routes)))
  const field = document.querySelector('textarea[name="details"]')
  assert.equal(field.required,false)
  assert.equal(document.querySelector('[name="address"]'),null)
  assert.doesNotMatch(document.body.textContent,/Хүргэлт/)
  field.value = '  Front logo  '
  await act(async () => document.querySelector('form').requestSubmit())
  assert.equal(rpc.mock.calls[0].arguments[1].delivery, 'Front logo')
  assert.equal(cart.clear.mock.callCount(),1)
  assert.equal(invoice.mock.callCount(),1)
  assert.match(document.querySelector('.payment-qr').src,/^data:image\/png;base64,/)
  const apps = document.querySelectorAll('.bank-tile')
  assert.equal(apps.length,3)
  assert.equal(apps[0].getAttribute('href'),'khanbank://q?data=123+abc')
  assert.match(apps[0].textContent,/Хаан банк/)
  assert.equal(apps[1].getAttribute('href'),'socialpay-payment://q?data=456')
  assert.match(apps[1].textContent,/SocialPay.*Голомт банк/)
  assert.equal(apps[2].querySelector('img').src,'https://qpay.mn/q/logo/m.png')
  await act(async () => apps[2].querySelector('img').dispatchEvent(new window.Event('error')))
  assert.equal(apps[2].querySelector('img').getAttribute('src'),'/images/banks/mbank.webp')
  assert.equal(apps[2].getAttribute('href'),'mbank://q?data=123')
  assert.equal(document.querySelector('a[href^="more:"]'),null)
  assert.doesNotMatch(document.body.textContent,/Botxon|Төлбөрийн хэлбэр/)
})
