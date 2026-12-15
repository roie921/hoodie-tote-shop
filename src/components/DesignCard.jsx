import { useRef, useState } from 'react'
import { Expand, Pencil, X } from 'lucide-react'
import { useUI } from '../hooks/useUI'
import { productLabel, palette, colors } from '../data/products'
import { CANVAS_HEIGHT, CANVAS_WIDTH, getPrintArea } from '../utils/mockups'
import ProductMockup from './ProductMockup'

const sampleColors = { hoodie: 'gray', 't-shirt': 'white', polo: 'black', tote: 'natural' }

// The stored artwork is a mostly transparent, full-size print canvas.
// Crop to the actual print area for a legible close-up without changing the source.
function PrintDetail({ category, side, src, alt }) {
  if (!category) return <img className="max-h-[55vh] mx-auto" src={src} alt={alt} />
  const { x, y, width, height } = getPrintArea(category, side)
  return (
    <div className="print-detail" style={{ aspectRatio: width + '/' + height }}>
      <img alt={alt} src={src} style={{
        width: (CANVAS_WIDTH / width) * 100 + '%',
        height: (CANVAS_HEIGHT / height) * 100 + '%',
        left: (-x / width) * 100 + '%',
        top: (-y / height) * 100 + '%',
      }} />
    </div>
  )
}

export default function DesignCard({ row, busy, onEdit }) {
  const { t, lang } = useUI()
  const dialog = useRef(null)
  const [view, setView] = useState(null)
  const [sample, setSample] = useState(null)
  const { products: product, design_json: design } = row
  const line = row.order_items?.[0]
  const kind = design.category || product?.categories?.slug
  const category = Object.hasOwn(palette, kind) ? kind : null
  const options = palette[category] || []
  const fromOrder = Object.keys(colors).find((key) => colors[key][0] === line?.color_name)
  const knownColor = [design.color, fromOrder].find((key) => options.includes(key))
  const color = knownColor || sample || sampleColors[category]
  const name = productLabel((lang === 'en' && product?.name_en) || product?.name) || (category ? t(category) : t('Загвар', 'Design'))
  const size = design.size || line?.size
  const editable = product && !line && design.format === 'layers-v1'
  const sides = ['front', 'back'].filter((side) => row[side])
  const preview = (side) => category
    ? <ProductMockup category={category} color={color} side={side} overlay={row[side]} alt={name + ' · ' + t(side)} />
    : <img className="w-full" src={row[side]} alt={t(side)} />
  return (
    <article className="panel space-y-4 min-w-0">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-semibold">{name}</h2>
        <time dateTime={row.updated_at} className="text-xs text-stone">
          {new Date(row.updated_at).toLocaleDateString(lang === 'en' ? 'en-GB' : 'mn-MN')}
        </time>
      </div>
      <div className="flex justify-center gap-2">
        {sides.map((side) => (
          <button key={side} type="button" className="design-tile"
            aria-label={t('Томруулж харах', 'Enlarge') + ' · ' + t(side)}
            onClick={() => { setView(side); dialog.current.showModal() }}>
            {preview(side)}
            <span>{t(side)} <Expand size={14} /></span>
          </button>
        ))}
      </div>
      {!sides.length && <p>{t('Зургийг ачаалж чадсангүй.', 'Preview unavailable.')}</p>}
      {category && (knownColor ? (
        <p className="text-sm text-stone">{t('color')} · {t(colors[color][0], color)}{size && ' · ' + size}</p>
      ) : (
        <div className="flex items-center flex-wrap gap-2 text-sm text-stone">
          <span>{t('Жишиг өнгө', 'Preview color')}</span>
          {options.map((key) => (
            <button key={key} type="button" className="swatch" style={{backgroundColor: colors[key][1]}}
              title={t(colors[key][0],key)} aria-label={t(colors[key][0],key)}
              aria-pressed={key === color} onClick={() => setSample(key)} />
          ))}
        </div>
      ))}
      {editable && <button disabled={!!busy} className="btn secondary w-full" onClick={() => onEdit(row)}>
        <Pencil />{busy === row.id ? t('loading') : t('edit')}
      </button>}
      <dialog ref={dialog} className="design-dialog" aria-label={name}
        onClose={() => setView(null)} onClick={(e) => { if (e.target === dialog.current) dialog.current.close() }}>
        {view && <div className="p-5 space-y-4">
          <header className="flex justify-between gap-3 items-center">
            <h2 className="text-lg font-semibold">{name} · {t(view)}</h2>
            <button className="icon" onClick={() => dialog.current.close()} aria-label={t('Хаах', 'Close')}><X /></button>
          </header>
          <div className="grid sm:grid-cols-[1.35fr_1fr] gap-4 items-center">
            <div className="design-surface">{preview(view)}</div>
            <div className="space-y-3">
              <h3 className="font-semibold text-sm">{t('Хэвлэх зураг', 'Print artwork')}</h3>
              <PrintDetail category={category} side={view} src={row[view]} alt={t(view)} />
              <a className="more" href={row[view]} target="_blank" rel="noopener noreferrer">
                {t('Эх зургийг нээх', 'Open artwork')} ↗
              </a>
            </div>
          </div>
          {sides.length > 1 && <div className="flex gap-2 justify-center">
            {sides.map((side) => <button key={side} className="chip" aria-pressed={side === view}
              onClick={() => setView(side)}>{t(side)}</button>)}
          </div>}
        </div>}
      </dialog>
    </article>
  )
}
