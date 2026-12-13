import { useAuth } from '../hooks/store'
import { useRemoteLoad } from '../hooks/useRemoteLoad'
import { useState, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { useUI } from '../hooks/useUI'
import { supabase } from '../lib/supabaseClient'
import { colors } from '../data/products'
import { formatPrice } from '../utils/format'
export default function Orders({ admin = false }) {
  const { t, lang } = useUI()
  const { user } = useAuth()
  const [rows, setRows] = useState(null)
  const [files, setFiles] = useState([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(
    async (signal) => {
      let query = supabase
        .from('orders')
        .select('*,order_items(*,products(*))')
        .order('created_at', { ascending: false })
      if (!admin) query = query.eq('user_id', user.id)
      const { data, error } = await (signal ? query.abortSignal(signal) : query)
      if (signal?.aborted) return
      if (error) {
        setMessage('error')
        setRows([])
        return
      }
      setRows(data)
      if (admin) {
        const art = await supabase.rpc('order_artwork')
        if (art.error) setMessage('error')
        else setFiles(art.data)
      }
    },
    [admin, user.id],
  )
  useRemoteLoad(load)
  async function pay(orderId, action) {
    setBusy(true)
    setMessage('')
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      const res = await fetch('/api/payments/' + action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
        body: JSON.stringify({ orderId }),
      })
      if (res.status === 503 || !res.headers.get('content-type')?.includes('application/json'))
        return setMessage('disabled')
      if (!res.ok) throw new Error()
      const result = await res.json()
      if (result.paid) await load()
      else if (result.url?.startsWith('https://')) window.location.assign(result.url)
      else setMessage('pending')
    } catch {
      setMessage('error')
    } finally {
      setBusy(false)
    }
  }
  async function artwork(path) {
    const { data, error } = await supabase.storage.from('custom-designs').download(path)
    if (error) return setMessage('error')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(data)
    link.download = path.split('/').pop()
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 5000)
  }
  return (
    <main className="wrap max-w-4xl py-12 space-y-6">
      <h1 className="title">{admin ? t('orders') : t('Миний захиалга', 'My orders')}</h1>
      {admin && (
        <Link to="/admin/products" className="more">
          ← {t('admin')}
        </Link>
      )}
      {message && (
        <p className="sticky top-20 z-10 p-4 bg-beige rounded-xl" role="status">
          {message === 'disabled'
            ? t('Онлайн төлбөр одоогоор идэвхгүй байна.', 'Online payments are currently unavailable.')
            : t(message)}
        </p>
      )}
      {!rows ? t('loading') : !rows.length && !message ? t('Захиалга байхгүй.', 'No orders yet.') : null}
      {rows?.map((o) => (
        <article key={o.id} className="panel space-y-4">
          <div className="flex gap-4 flex-wrap justify-between font-semibold">
            <span>
              #{o.id.slice(0, 8)} ·{' '}
              {new Date(o.created_at).toLocaleDateString(lang === 'mn' ? 'mn-MN' : 'en-GB')}
            </span>
            <span className="green">
              {t(o.status)} {o.paid_at && '· ' + t('paid')}
            </span>
          </div>
          <p className="break-words">
            {o.recipient_name} · {o.phone} · {o.address}
          </p>
          {o.order_items.map((i) => {
            const art = files.find((f) => f.line_id === i.id)
            return (
              <div key={i.id}>
                {(lang === 'en' && i.products?.name_en) || i.product_name} ·{' '}
                {lang === 'en'
                  ? Object.keys(colors).find((key) => colors[key][0] === i.color_name) || i.color_name
                  : i.color_name}{' '}
                {i.size} × {i.quantity}
                {['front', 'back'].map(
                  (side) =>
                    art?.[side + '_path'] && (
                      <button
                        key={side}
                        className="more ml-3"
                        onClick={() => artwork(art[side + '_path'])}
                      >
                        {t(side)} ↓
                      </button>
                    ),
                )}
              </div>
            )
          })}
          <strong className="block">{formatPrice(o.total_price)}</strong>
          {!admin && o.status === 'pending' && o.request_id && o.total_price > 0 && (
            <div className="flex gap-3 flex-wrap">
              <button disabled={busy} className="btn primary" onClick={() => pay(o.id, 'invoice')}>
                {t('QPay төлбөр', 'Pay via QPay')}
              </button>
              <button disabled={busy} className="btn secondary" onClick={() => pay(o.id, 'status')}>
                {t('Төлбөр шалгах', 'Check payment')}
              </button>
            </div>
          )}
        </article>
      ))}
    </main>
  )
}
