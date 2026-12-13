import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { useUI } from '../hooks/useUI'
import ProductMockup from './ProductMockup'
import { formatPrice } from '../utils/format'
export default function ProductCard({ product: p, design = false }) {
  const { t } = useUI()
  const [selected, select] = useState()
  const color =
    p.colors.find((c) => c.id === selected) ||
    p.colors.find((c) => p.variants.some((v) => v.color_key === c.id && v.stock_quantity)) ||
    p.colors[0]
  const to = `/products/${p.id}${design ? '/design' : ''}?color=${color.id}`
  return (
    <article className="min-w-0">
      <Link className="photo studio relative" to={to}>
        <ProductMockup category={p.category} color={color.id} alt={p.name} />
        {p.preview || !p.variants.some((v) => v.stock_quantity) ? (
          <span className="absolute left-2 top-2 rounded-full bg-[var(--paper)] px-3 py-1 text-xs">
            {p.preview ? t('Жишээ', 'Preview') : t('sold')}
          </span>
        ) : null}
      </Link>
      <Link to={to} className="mt-4 flex justify-between gap-2 font-semibold sm:text-lg">
        {p.name}
        <ArrowUpRight className="shrink-0" size={18} />
      </Link>
      <div className="mt-2 flex flex-wrap justify-between items-center gap-2">
        <span className="font-medium">{formatPrice(p.price)}</span>
        <div className="flex gap-2.5 p-1">
          {p.colors.map((c) => (
            <button
              key={c.id}
              title={c.name}
              aria-label={c.name}
              aria-pressed={color.id === c.id}
              className="swatch mini"
              style={{ background: c.hex }}
              onClick={() => select(c.id)}
            />
          ))}
        </div>
      </div>
    </article>
  )
}
