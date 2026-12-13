import { useProducts } from '../hooks/store'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { categories } from '../data/products'
import { useUI } from '../hooks/useUI'
import ProductCard from '../components/ProductCard'
import CatalogState from '../components/CatalogState'
export default function Products() {
  const { t } = useUI()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const { products, categoryNames } = useProducts()
  const filter = params.get('category') || 'all',
    design = params.has('design')
  const results = products.filter(
    (p) =>
      (filter === 'all' || filter === p.category) &&
      p.name.toLowerCase().includes(search.trim().toLowerCase()),
  )
  return (
    <main className="wrap py-12">
      <div className="headline flex-wrap">
        <h1 className="title">
          {design
            ? t('Загвар оруулах бүтээгдэхүүнээ сонгоно уу', 'Choose a product to customize')
            : t('products')}
        </h1>
        <input
          type="search"
          className="field max-w-xs"
          aria-label={t('Хайх', 'Search')}
          placeholder={t('Бүтээгдэхүүн хайх', 'Search products')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="mb-8 flex flex-wrap gap-2">
        {['all', ...categories.filter((k) => categoryNames[k])].map((k) => (
          <button
            className="chip"
            key={k}
            aria-pressed={k === filter}
            onClick={() =>
              setParams({ ...(design && { design: 1 }), ...(k !== 'all' && { category: k }) })
            }
          >
            {categoryNames[k] || t(k)}
          </button>
        ))}
      </div>
      <CatalogState />
      {products.length > 0 && !results.length && (
        <p>{t('Тохирох бараа олдсонгүй.', 'No matches found.')}</p>
      )}
      <div className="grid-shop">
        {results.map((p) => (
          <ProductCard key={p.id} product={p} design={design} />
        ))}
      </div>
    </main>
  )
}
