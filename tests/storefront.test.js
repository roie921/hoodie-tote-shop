import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { JSDOM } from 'jsdom'
import { createServer } from 'vite'
import { createElement as h, act } from 'react'

test('guest can switch preferences, choose an in-stock variant and reach the sign-in guard', async (t) => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' })
  const { window } = dom
  Object.assign(globalThis, {
    window,
    document: window.document,
    sessionStorage: window.sessionStorage,
    localStorage: window.localStorage,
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
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('https://example.test'),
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
  assert.equal(document.documentElement.lang, 'mn')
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
  assert.match(document.body.textContent, /200₮/)
  await click('Decrease')
  assert.match(document.body.textContent, /100₮/)
  await click('Checkout →')
  assert.equal(document.querySelector('h1').textContent, 'Sign in')
})
