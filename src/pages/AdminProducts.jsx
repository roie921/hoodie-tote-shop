import { useProducts } from '../hooks/store'
import { useRemoteLoad } from '../hooks/useRemoteLoad'
import { useState, useCallback } from 'react'
import AccountNav from '../components/AccountNav'
import { Plus, X } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'
import { useUI } from '../hooks/useUI'
import { palette, colors, sizes, productLabel } from '../data/products'
import { formatPrice } from '../utils/format'

function variantsFor(category, keys, stock) {
  return keys.flatMap((key) =>
    (category === 'tote' ? [null] : sizes).map((size) => ({
      size,
      color_key: key,
      color_name: colors[key][0],
      color_hex: colors[key][1],
      stock_quantity: stock,
    })),
  )
}

// Compatibility for installations that still have the original catalog schema.
// Keep the row hidden until its inventory is ready.
async function addLegacyProduct(product, variants) {
  const created = await supabase
    .from('products')
    .insert({ ...product, is_active: false })
    .select('id')
    .single()
  if (created.error) return created
  const inventory = await supabase
    .from('product_variants')
    .insert(variants.map((v) => ({ ...v, product_id: created.data.id })))
  if (inventory.error || !product.is_active) return inventory
  return supabase.from('products').update({ is_active: true }).eq('id', created.data.id)
}

export default function AdminProducts() {
  const { t, lang } = useUI()
  const [search, setSearch] = useState('')
  const [scope, setScope] = useState('all')
  const [creating, setCreating] = useState(false)
  const { refreshProducts } = useProducts()
  const [rows, setRows] = useState([])
  const [categories, setCategories] = useState([])
  const legacy = categories.length > 0 && !('name_en' in categories[0])
  const [editing, edit] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const load = useCallback(async (signal = new AbortController().signal) => {
    const [p, c] = await Promise.all([
      supabase
        .from('products')
        .select('*,categories(name,slug),product_variants(*)')
        .order('created_at', { ascending: false })
        .abortSignal(signal),
      supabase.from('categories').select('*').order('slug').abortSignal(signal),
    ])
    if (signal?.aborted) return
    if (p.error || c.error) {
      setMessage('error')
      return
    }
    setRows(p.data)
    setCategories(c.data)
  }, [])
  useRemoteLoad(load)
  async function run(action, reset) {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      const { error } = await action()
      if (error) throw error
      reset?.()
      await Promise.all([load(), refreshProducts()])
      setMessage('saved')
    } catch {
      setMessage('error')
    } finally {
      setBusy(false)
    }
  }
  function save(event) {
    event.preventDefault()
    const form = event.currentTarget
    const data = Object.fromEntries(new FormData(form))
    const category_id = editing?.category_id || data.category_id
    const category = categories.find((c) => c.id === category_id)?.slug
    const product = {
      name: data.name.trim(),
      slug: data.slug,
      description: data.description.trim(),
      ...(!legacy && { name_en: data.name_en?.trim(), description_en: data.description_en?.trim() }),
      price: Number(data.price),
      is_active: !!data.active,
      category_id,
    }
    if (!product.name || (!legacy && !product.name_en) || !palette[category]) return setMessage('error')
    const variants = variantsFor(category, palette[category], Number(data.stock))
    run(
      () =>
        editing
          ? supabase.from('products').update(product).eq('id', editing.id)
          : legacy
            ? addLegacyProduct(product, variants)
            : supabase.rpc('add_product', { product, variants }),
      () => {
        form.reset()
        edit(null)
        setCreating(false)
      },
    )
  }
  const fields = [
    ['name', t('name') + ' (MN)'],
    ['name_en', t('name') + ' (EN)'],
    ['slug', t('Хаяг', 'Slug')],
    ['price', t('price') + ' ₮'],
    ['description', t('Тайлбар', 'Description') + ' (MN)'],
    ['description_en', t('Тайлбар', 'Description') + ' (EN)'],
  ]
  const low = (v) => v.is_active && v.stock_quantity <= 5
  const variants = rows.flatMap((p) => p.product_variants)
  const visible = rows.filter((p) =>
    [p.slug,p.name,p.name_en,productLabel(p.name)].join(' ').toLowerCase().includes(search.toLowerCase().trim())
    && (scope === 'all' || (scope === 'low' ? p.product_variants.some(low) : scope === 'hidden' ? !p.is_active : p.categories?.slug === scope)),
  )
  return (
    <main className="wrap py-10 space-y-7">
      <AccountNav admin />
      <div className="headline">
        <h1 className="title">{t('admin')}</h1>
        <button className="btn primary" onClick={() => { edit(null); setCreating(!creating) }}>
          {creating ? <X /> : <Plus />}{creating ? t('Болих', 'Cancel') : t('Бүтээгдэхүүн нэмэх', 'Add product')}
        </button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="metric">{t('products')}<strong>{rows.length}</strong></div>
        <div className="metric">{t('Нийт үлдэгдэл', 'Units in stock')}<strong>{variants.reduce((sum,v) => sum + v.stock_quantity,0)}</strong></div>
        <button className="metric text-left hover:underline" onClick={() => setScope(scope === 'low' ? 'all' : 'low')}>
          {t('5 хүртэл үлдсэн хувилбар', 'Variants with ≤5 units')}<strong>{variants.filter(low).length}</strong>
        </button>
        <button className="metric text-left hover:underline" onClick={() => setScope(scope === 'hidden' ? 'all' : 'hidden')}>
          {t('Идэвхгүй бараа', 'Hidden products')}<strong>{rows.filter((p) => !p.is_active).length}</strong>
        </button>
      </div>
      {legacy && (
        <p role="alert">
          {t(
            'Бүтээгдэхүүний шинэ удирдлагыг ашиглахын тулд өгөгдлийн санг шинэчилнэ үү.',
            'Update the database to use the new product controls.',
          )}
        </p>
      )}
      {message && (
        <button
          role="status"
          className="sticky top-20 z-10 rounded-xl bg-beige p-4 shadow"
          onClick={() => setMessage('')}
        >
          {message === 'error' ? t('error') : t('Хадгалагдлаа', 'Saved')} ×
        </button>
      )}
      {(editing || creating) && <form key={editing?.id || 'new'} onSubmit={save} className="panel grid gap-4 md:grid-cols-2">
        <h2 className="text-xl font-semibold md:col-span-2">
          {editing ? t('Бүтээгдэхүүн засах', 'Edit product') : t('Бүтээгдэхүүн нэмэх', 'Add product')}
        </h2>
        {fields
          .filter(([name]) => !legacy || !name.endsWith('_en'))
          .map(([name, label]) => (
            <label key={name}>
              {label}
              <input
                className="field mt-1"
                name={name}
                required={!name.startsWith('description')}
                type={name === 'price' ? 'number' : 'text'}
                min="0"
                pattern={name === 'slug' ? '[a-z0-9]+(-[a-z0-9]+)*' : undefined}
                defaultValue={editing?.[name] || (name === 'price' ? 0 : '')}
              />
            </label>
          ))}
        <label>
          {t('category')}
          <select
            required
            className="field"
            name="category_id"
            disabled={!!editing}
            defaultValue={editing?.category_id}
          >
            {categories
              .filter((c) => palette[c.slug])
              .map((c) => (
                <option value={c.id} key={c.id}>
                  {t(c.slug)}
                </option>
              ))}
          </select>
        </label>
        {!editing && (
          <label>
            {t('Хувилбар бүрийн үлдэгдэл', 'Initial stock per variant')}
            <input className="field" type="number" min="0" name="stock" required defaultValue={0} />
          </label>
        )}
        <label>
          <input type="checkbox" name="active" defaultChecked={editing?.is_active ?? true} />{' '}
          {t('active')}
        </label>
        <div className="flex gap-4 md:col-span-2">
          <button className="btn primary" disabled={busy}>
            {t('save')}
          </button>
          {editing && (
            <button type="button" onClick={() => edit(null)}>
              {t('Болих', 'Cancel')}
            </button>
          )}
        </div>
      </form>}
      <details className="panel">
        <summary className="cursor-pointer font-semibold">{t('category')}</summary>
        {categories.map((c) => (
          <form
            key={c.id}
            className="mt-4 grid sm:grid-cols-4 gap-3 items-center"
            onSubmit={(e) => {
              e.preventDefault()
              const d = new FormData(e.currentTarget)
              run(() =>
                supabase
                  .from('categories')
                  .update({
                    name: d.get('mn'),
                    ...(!legacy && { name_en: d.get('en') }),
                    is_active: d.has('active'),
                  })
                  .eq('id', c.id),
              )
            }}
          >
            <label>
              MN
              <input className="field" name="mn" required defaultValue={c.name} />
            </label>
            {!legacy && (
              <label>
                EN
                <input className="field" required name="en" defaultValue={c.name_en} />
              </label>
            )}
            <label>
              <input type="checkbox" defaultChecked={c.is_active} name="active" /> {t('active')}
            </label>
            <button className="btn secondary" disabled={busy}>
              {t('save')}
            </button>
          </form>
        ))}
      </details>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-xl font-semibold">{t('products')} ({visible.length})</h2>
        <input className="field sm:max-w-72" type="search" value={search} onChange={(e) => setSearch(e.target.value)}
          aria-label={t('Бараа хайх', 'Search products')} placeholder={t('Бараа хайх', 'Search products')} />
        <select value={scope} className="field sm:max-w-64" aria-label={t('Шүүлтүүр', 'Filter')} onChange={(e) => setScope(e.target.value)}>
          <option value="all">{t('all')}</option>
          <option value="low">{t('Үлдэгдэл 5 хүртэл', 'Stock ≤5')}</option>
          <option value="hidden">{t('Идэвхгүй бараа', 'Hidden products')}</option>
          {categories.map((c) => <option key={c.id} value={c.slug}>{t(c.slug)}</option>)}
        </select>
      </div>
      {!!rows.length && !visible.length && <p>{t('Тохирох бараа алга.', 'No matching products.')}</p>}
      {visible.map((row) => (
        <article className="panel space-y-4" key={row.id}>
          <div className="flex flex-wrap gap-4 items-center">
            <strong>{productLabel((lang === 'en' && row.name_en) || row.name)}</strong>
            <span>{formatPrice(row.price)}</span>
            {!row.is_active && <span>{t('Идэвхгүй', 'Hidden')}</span>}
            <button
              className="more sm:ml-auto"
              onClick={() => {
                edit(row)
                setCreating(false)
                window.scrollTo(0, 0)
              }}
            >
              {t('edit')}
            </button>
            <button
              disabled={busy}
              onClick={() => {
                if (window.confirm(row.name + ' · ' + t('remove') + '?'))
                  run(
                    () => supabase.from('products').delete().eq('id', row.id),
                    () => {
                      if (editing?.id === row.id) edit(null)
                    },
                  )
              }}
            >
              {t('remove')}
            </button>
          </div>
          <details key={scope} open={scope === 'low'}>
            <summary className="cursor-pointer">
              {t('stock')} ({row.product_variants.length})
            </summary>
            {[...row.product_variants]
              .filter((v) => scope !== 'low' || low(v))
              .sort(
                (a, b) =>
                  a.color_key.localeCompare(b.color_key) ||
                  sizes.indexOf(a.size) - sizes.indexOf(b.size),
              )
              .map((v) => (
                <form
                  className="mt-3 flex flex-wrap items-center gap-3"
                  key={v.id + '-' + v.stock_quantity + '-' + v.is_active}
                  onSubmit={(e) => {
                    e.preventDefault()
                    const d = new FormData(e.currentTarget)
                    run(() =>
                      supabase
                        .from('product_variants')
                        .update({ stock_quantity: Number(d.get('stock')), is_active: d.has('active') })
                        .eq('id', v.id)
                        .eq('stock_quantity', v.stock_quantity)
                        .select('id')
                        .single(),
                    )
                  }}
                >
                  <span className="w-40">
                    {t(v.color_name, v.color_key)} · {v.size}
                  </span>
                  <input
                    className="field max-w-24"
                    name="stock"
                    type="number"
                    min="0"
                    required
                    aria-label={t('stock')}
                    defaultValue={v.stock_quantity}
                  />
                  <label>
                    <input name="active" type="checkbox" defaultChecked={v.is_active} /> {t('active')}
                  </label>
                  <button className="btn secondary" disabled={busy}>
                    {t('save')}
                  </button>
                </form>
              ))}
            {palette[row.categories?.slug]
              ?.filter((key) => !row.product_variants.some((v) => v.color_key === key))
              .map((key) => (
                <button
                  key={key}
                  className="chip m-2"
                  disabled={busy}
                  onClick={() =>
                    run(() =>
                      supabase.from('product_variants').insert(
                        variantsFor(row.categories.slug, [key], 0).map((v) => ({
                          ...v,
                          product_id: row.id,
                        })),
                      ),
                    )
                  }
                >
                  + {t(colors[key][0], key)}
                </button>
              ))}
          </details>
        </article>
      ))}
    </main>
  )
}
