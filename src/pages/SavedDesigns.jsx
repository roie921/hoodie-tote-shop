import { useState, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useAuth, useDesigns } from '../hooks/store'
import { useUI } from '../hooks/useUI'
import { useRemoteLoad } from '../hooks/useRemoteLoad'
import { listDesigns, restoreDesign } from '../utils/savedDesigns'
import DesignCard from '../components/DesignCard'
import AccountNav from '../components/AccountNav'

export default function SavedDesigns() {
  const { user } = useAuth()
  const { saveDesign } = useDesigns()
  const { t } = useUI()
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
        {rows?.map((row) => (
          <DesignCard key={row.id} row={row} busy={busy} onEdit={open} />
        ))}
      </div>
    </main>
  )
}
