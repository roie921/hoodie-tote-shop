import { ProductContext } from '../hooks/store'
import { useRemoteLoad } from '../hooks/useRemoteLoad'
import { useCallback, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useUI } from '../hooks/useUI'
import { categories, palette, previewRows, productLabel } from '../data/products'

const examples = previewRows()
const featured = examples.map((p) => p.slug)
function normalizeProduct(row, lang) {
  const category = row.categories.slug
  const order = palette[category]
  const variants = row.product_variants
    .filter((v) => v.is_active && order.includes(v.color_key))
    .sort((a, b) => order.indexOf(a.color_key) - order.indexOf(b.color_key))
  const colors = [
    ...new Map(
      variants.map((v) => [
        v.color_key,
        { id: v.color_key, name: lang === 'en' ? v.color_key : v.color_name, hex: v.color_hex },
      ]),
    ).values(),
  ]
  const sample = examples.find((p) => p.slug === row.slug)
  const translate = (k) => (lang === 'en' ? row[k + '_en'] || sample?.[k + '_en'] || row[k] : row[k])
  return {
    id: row.slug,
    dbId: row.id,
    category,
    name: productLabel(translate('name')),
    description: translate('description'),
    price: row.price,
    colors,
    variants,
    preview: !!row.preview,
  }
}
export function ProductProvider({ children }) {
  const { lang, t } = useUI()
  const [state, setState] = useState({ rows: [], loading: true, error: false })
  const refreshProducts = useCallback(async (signal) => {
    const query = supabase
      .from('products')
      .select('*,categories(*),product_variants(*)')
      .eq('is_active', true)
      .order('created_at', { ascending: false })
    const { data, error } = await (signal instanceof AbortSignal ? query.abortSignal(signal) : query)
    if (signal?.aborted) return
    const rows = (data || []).filter(
      (p) => p.categories?.is_active && categories.includes(p.categories.slug),
    )
    // On the original two-category schema, show an explicitly marked preview of new types.
    const legacy = rows.length && !('name_en' in rows[0])
    const extra = error
      ? examples
      : legacy
        ? examples.filter((p) => !rows.some((row) => row.categories.slug === p.categories.slug))
        : []
    setState({ rows: [...rows, ...extra], loading: false, error: !!error, legacy: !!legacy })
  }, [])
  useRemoteLoad(refreshProducts)
  const products = state.rows
    .map((row) => normalizeProduct(row, lang))
    .filter((p) => p.colors.length)
    .sort((a, b) => (featured.indexOf(a.id) + 1 || 100) - (featured.indexOf(b.id) + 1 || 100))
  const categoryNames = Object.fromEntries(
    state.rows.map(({ categories: c }) => [c.slug, productLabel(lang === 'en' ? c.name_en : c.name) || t(c.slug)]),
  )
  return (
    <ProductContext.Provider
      value={{
        ...state,
        products,
        categoryNames,
        refreshProducts,
        getProductById: (id) => products.find((p) => p.id === id),
      }}
    >
      {children}
    </ProductContext.Provider>
  )
}
