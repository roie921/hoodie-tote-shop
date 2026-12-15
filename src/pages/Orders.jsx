import { useAuth, useProducts } from '../hooks/store'
import { useRemoteLoad } from '../hooks/useRemoteLoad'
import { useState, useCallback, useEffect, useEffectEvent, useRef } from 'react'
import { RefreshCw } from 'lucide-react'
import AccountNav from '../components/AccountNav'
import OrderCard from '../components/OrderCard'
import { stages } from '../data/orders'
import { Link } from 'react-router-dom'
import { useUI } from '../hooks/useUI'
import { supabase } from '../lib/supabaseClient'
import { productLabel } from '../data/products'
import { formatPrice } from '../utils/format'

import { paymentRequest } from '../lib/payments'

export default function Orders({ admin = false }) {
  const { t } = useUI()
  const products = useProducts()
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const latest = useRef(0)
  const { user } = useAuth()
  const [rows, setRows] = useState(null)
  const [files, setFiles] = useState([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(
    async (signal) => {
      const request = ++latest.current
      let query = supabase
        .from('orders')
        .select('*,order_items(*,products(name_en)),payments(status)')
        .order('created_at', { ascending: false })
      if (!admin) query = query.eq('user_id', user.id)
      const { data, error } = await query.abortSignal(signal || new AbortController().signal)
      if (signal?.aborted || request !== latest.current) return
      if (error) {
        setMessage('error')
        setRows([])
        return
      }
      setRows(data.filter((o) => o.status !== 'cancelled').map((o) =>
        o.status === 'shipped' ? { ...o, status: 'processing' } : o,
      ))
      setMessage((current) => current === 'error' ? '' : current)
      if (admin) {
        const art = await supabase.rpc('order_artwork')
        if (signal?.aborted || request !== latest.current) return
        if (art.error) setMessage('error')
        else setFiles(art.data)
      }
    },
    [admin, user.id],
  )
  useRemoteLoad(load)
  // Botxon sends one webhook. Recheck open invoices if it never reached this deployment.
  const refreshing = useRef(false)
  const refreshOrders = useEffectEvent(async (signal) => {
    if (document.hidden || refreshing.current || signal.aborted) return
    refreshing.current = true
    try {
      if (!admin) {
        const pending = rows?.filter((order) =>
          order.status === 'pending' && !order.paid_at && order.request_id &&
          (!order.expires_at || Date.parse(order.expires_at) > Date.now()) &&
          order.payments?.some((p) => p.status === 'pending')
        ) || []
        await Promise.allSettled(pending.map(async ({ id }) => {
          const res = await paymentRequest('status', id, signal)
          if (!res.ok) return
          const result = await res.json()
          if (signal.aborted || (!result.paid && !result.failed)) return
          setMessage(result.paid ? 'paid' : 'failed')
        }))
      }
      if (!signal.aborted) await load(signal)
    } finally {
      refreshing.current = false
    }
  })
  useEffect(() => {
    if (busy) return
    const controller = new AbortController()
    const refresh = () => refreshOrders(controller.signal)
    const timer = setInterval(refresh, 15000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller.abort()
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [busy, user.id, admin])
  async function changeStatus(orderId, status) {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      const { data, error } = await supabase.rpc('change_order_status', { order_key: orderId, next_status: status })
      if (error) throw error
      if (data && status === 'cancelled') {
        setRows((current) => current.filter((o) => o.id !== orderId))
        setMessage('removed')
      } else setMessage(data ? 'saved' : 'changed')
      await load()
      if (data && status === 'cancelled') await products?.refreshProducts?.()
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
  const filtered = rows?.filter((order) => {
    if (filter === 'active' && order.status === 'completed') return false
    if (filter === 'history' && order.status !== 'completed') return false
    if (admin && filter !== 'all' && filter !== order.status) return false
    return [order.id, order.recipient_name, order.phone, ...order.order_items.map((i) => productLabel(i.product_name))]
      .join(' ').toLowerCase().includes(search.toLowerCase().trim().replace(/^#/, ''))
  })
  const tabs = admin ? ['all', ...stages] : ['all', 'active', 'history']
  return (
    <main className="account-page">
      <AccountNav admin={admin} />
      <div className="flex justify-between gap-3 items-center">
        <h1 className="title">{admin ? t('orders') : t('myOrders')}</h1>
        <button className="icon" aria-label={t('Шинэчлэх', 'Refresh')} disabled={busy} onClick={() => load()}>
          <RefreshCw />
        </button>
      </div>
      {admin && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="metric">{t('pending')}<strong>{rows?.filter((o) => o.status === 'pending').length ?? '…'}</strong></div>
          <div className="metric">{t('processing')}<strong>{rows?.filter((o) => o.status === 'processing').length ?? '…'}</strong></div>
          <div className="metric col-span-2 sm:col-span-1">{t('Баталгаажсан төлбөр', 'Confirmed payments')}
            <strong>{rows ? formatPrice(rows.reduce((sum,o) => sum + (o.paid_at ? o.total_price : 0), 0)) : '…'}</strong>
          </div>
        </div>
      )}
      <div className="grid gap-4">
        {admin && <input type="search" className="field" value={search}
          placeholder={t('Захиалгын дугаар, нэр, утас, бараагаар хайх', 'Search ID, name, phone or item')}
          aria-label={t('Захиалга хайх', 'Find order')} onChange={(e) => setSearch(e.target.value)} />}
        <div className="flex gap-2 flex-wrap">
          {tabs.map((key) => (
            <button key={key} className="chip" aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {key === 'active' ? t('Явагдаж буй', 'In progress') : key === 'history' ? t('Түүх', 'History') : t(key)}
            </button>
          ))}
        </div>
      </div>
      {message && (
        <p className="sticky top-20 z-10 p-4 bg-beige rounded-xl" role="status">
          {message === 'failed' ? t('Нэхэмжлэл хүчингүй боллоо.', 'This invoice is no longer valid.')
            : message === 'changed' ? t('Захиалгын төлөв өөрчлөгдсөн байна. Дахин шалгана уу.', 'Order status changed. Please review.')
            : message === 'removed' ? t('Захиалгыг цуцалж устгалаа.', 'Order cancelled and removed.')
            : message === 'saved' ? t('Захиалгын төлөв шинэчлэгдлээ.', 'Order status updated.') : t(message)}
        </p>
      )}
      {!rows ? t('loading') : !filtered.length && message !== 'error' ? (
        <div className="panel text-center space-y-4">
          <p>{rows.length ? t('Тохирох захиалга алга.', 'No matching orders.') : t('Захиалга байхгүй.', 'No orders yet.')}</p>
          {!admin && !rows.length && <Link className="btn primary" to="/products">{t('browse')}</Link>}
        </div>
      ) : null}
      {filtered?.map((order) => <OrderCard key={order.id} order={order} admin={admin}
        files={files} busy={busy} change={changeStatus} artwork={artwork} />)}
    </main>
  )
}
