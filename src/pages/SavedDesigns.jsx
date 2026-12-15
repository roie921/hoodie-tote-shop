import { useState, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, Pencil } from 'lucide-react'
import { useAuth, useDesigns } from '../hooks/store'
import { useUI } from '../hooks/useUI'
import { useRemoteLoad } from '../hooks/useRemoteLoad'
import { listDesigns, restoreDesign } from '../utils/savedDesigns'
import { productLabel, palette, colors } from '../data/products'
import AccountNav from '../components/AccountNav'
import ProductMockup from '../components/ProductMockup'

export default function SavedDesigns() {
  const { user } = useAuth()
  const { saveDesign } = useDesigns()
  const { t, lang } = useUI()
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState(null)
  const [failed, setFailed] = useState(false)
  const navigate = useNavigate()
  const load = useCallback(async (signal = new AbortController().signal) => {
    setFailed(false)
    try {
      const designs = await listDesigns(user.id, signal)
      if (!signal.aborted) setRows(designs)
    } catch {
      if (!signal.aborted) setFailed(true)
    }
  }, [user.id])
  useRemoteLoad(load)
  async function open(row) {
    setBusy(row.id)
    setFailed(false)
    try {
      const slug = row.products.slug
      const { color, size } = row.design_json
      const query = new URLSearchParams({ color })
      if (size) query.set('size', size)
      saveDesign(slug, await restoreDesign(user.id, row))
      navigate('/products/' + slug + '/design?' + query)
    } catch {
      setFailed(true)
    } finally {
      setBusy(null)
    }
  }
  return (
    <main className="account-page">
      <AccountNav />
      <div className="flex flex-wrap justify-between items-center gap-4">
        <h1 className="title">{t('designs')}</h1>
        <Link to="/products" className="btn primary"><Plus />{t('Шинэ загвар', 'New design')}</Link>
      </div>
      {failed && <p role="alert">{t('error')} <button className="more" onClick={() => load()}>{t('retry')}</button></p>}
      {!rows && !failed && <p>{t('loading')}</p>}
      {rows?.length === 0 && <p className="panel">{t('Загвар засварлагч дээр хадгалсан загварууд энд харагдана.', 'Designs saved in the studio will appear here.')}</p>}
      <div className="grid gap-5 sm:grid-cols-2">
        {rows?.map((row) => {
          const product = row.products
          const category = product?.categories?.slug
          const line = row.order_items?.[0]
          const color = row.design_json.color || Object.keys(colors).find((key) => colors[key][0] === line?.color_name)
          const editable = product && !line && row.design_json.format === 'layers-v1'
          return (
            <article className="panel space-y-4" key={row.id}>
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-semibold">{productLabel((lang === 'en' && product?.name_en) || product?.name) || t('Загвар', 'Design')}</h2>
                <time className="text-xs text-stone">{new Date(row.updated_at).toLocaleDateString(lang === 'en' ? 'en-GB' : 'mn-MN')}</time>
              </div>
              <div className="flex justify-center gap-2">
                {['front','back'].map((side) => row[side] && (
                  <a key={side} className="w-1/2 text-center text-xs rounded-xl bg-[var(--studio)] text-black p-2"
                     href={row[side]} target="_blank" rel="noopener noreferrer">
                    {palette[category]?.includes(color)
                      ? <ProductMockup category={category} color={color} side={side} overlay={row[side]} alt={t(side)} />
                      : <img className="w-full" src={row[side]} alt={t(side)} />}
                    {t(side)}
                  </a>
                ))}
              </div>
              {!row.front && !row.back && <p>{t('Зургийг ачаалж чадсангүй.', 'Preview unavailable.')}</p>}
              {editable ? <button disabled={!!busy} className="btn secondary w-full" onClick={() => open(row)}>
                <Pencil />{busy === row.id ? t('loading') : t('edit')}
              </button> : <p className="text-sm text-stone">{line ? t('Захиалсан загвар', 'Ordered design') : t('Урьдчилан харах', 'Preview')}</p>}
            </article>
          )
        })}
      </div>
    </main>
  )
}
