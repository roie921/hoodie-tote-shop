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

async function paymentRequest(action, orderId, provider, signal) {
  const { data: { session } } = await supabase.auth.getSession()
  return fetch('/api/payments/' + action, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
    body: JSON.stringify({ orderId, provider }),
  })
}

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
  const [methods, setMethods] = useState(null)
  const [checkout, setCheckout] = useState(null)
  const needsPayment = !admin && rows?.some((o) => o.status === 'pending' && o.request_id && o.total_price > 0)
  useEffect(() => {
    if (!needsPayment) return
    const controller = new AbortController()
    fetch('/api/payments/invoice', { signal: controller.signal })
      .then((res) => res.ok ? res.json() : {})
      .then((data) => { if (!controller.signal.aborted) setMethods(data) })
      .catch(() => { if (!controller.signal.aborted) setMethods({}) })
    return () => controller.abort()
  }, [needsPayment])
  const load = useCallback(
    async (signal) => {
      const request = ++latest.current
      let query = supabase
        .from('orders')
        .select('*,order_items(*,products(name_en)),payments(provider,status)')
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
      if (!admin && methods?.botxon) {
        const pending = rows?.filter((order) =>
          order.status === 'pending' && !order.paid_at && order.request_id &&
          (!order.expires_at || Date.parse(order.expires_at) > Date.now()) &&
          (order.payments?.some((p) => p.provider === 'botxon' && p.status === 'pending') ||
            (checkout?.provider === 'botxon' && checkout.orderId === order.id))
        ) || []
        await Promise.allSettled(pending.map(async ({ id }) => {
          const res = await paymentRequest('status', id, undefined, signal)
          if (!res.ok) return
          const result = await res.json()
          if (signal.aborted || (!result.paid && !result.failed)) return
          setMessage(result.paid ? 'paid' : 'failed')
          setCheckout((current) => current?.orderId === id ? null : current)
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
      const invoice = rows.find((o) => o.id === orderId)?.payments?.find((p) => p.status !== 'failed')
      let data
      if (status === 'cancelled' && (invoice?.provider === 'qpay' ||
        (checkout?.provider === 'qpay' && checkout.orderId === orderId))) {
        const res = await paymentRequest('cancel', orderId)
        if (!res.ok) {
          await load()
          return setMessage('cancelError')
        }
        data = (await res.json()).cancelled
      } else {
        const result = await supabase.rpc('change_order_status', { order_key: orderId, next_status: status })
        if (result.error) throw result.error
        data = result.data
      }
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
  async function pay(orderId, action, provider) {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      const res = await paymentRequest(action, orderId, provider)
      if (res.status === 429) return setMessage('rateLimit')
      if (res.status === 503 || !res.headers.get('content-type')?.includes('application/json'))
        return setMessage('disabled')
      if (res.status === 409) {
        const { error } = await res.json()
        setMessage(error === 'other_provider' ? 'locked' : 'changed')
        return await load()
      }
      if (!res.ok) {
        await load()
        return setMessage('paymentError')
      }
      const result = await res.json()
      if (result.paid || result.failed) {
        setMessage(result.paid ? 'paid' : 'failed')
        setCheckout((current) => current?.orderId === orderId ? null : current)
        await load()
      }
      else if (result.sandboxConfirmed) setMessage('testPaid')
      else if (result.qpay || result.botxon)
        setCheckout({ provider, details: result.qpay || result.botxon, sandbox: result.sandbox, orderId })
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
          {message === 'disabled' ? t('Онлайн төлбөр одоогоор идэвхгүй байна.', 'Online payments are currently unavailable.')
            : message === 'rateLimit' ? t('Олон хүсэлт ирсэн байна. Нэг минутын дараа дахин оролдоно уу.', 'Too many requests. Please try again in one minute.')
            : message === 'failed' ? t('Нэхэмжлэл хүчингүй боллоо. Төлбөрийн хэлбэрээ дахин сонгоно уу.', 'Invoice failed. Please select a payment method again.')
            : message === 'locked' ? t('Өөр төлбөрийн хэлбэрээр нэхэмжлэл үүссэн байна.', 'An invoice already exists with a different provider.')
            : message === 'testPaid' ? t('Туршилтын төлбөр баталгаажлаа. Захиалгын төлөв хэвээр үлдэнэ.', 'Sandbox payment verified. Order status is unchanged.')
            : message === 'paymentError' ? t('Төлбөрийг баталгаажуулж чадсангүй. Данснаас мөнгө гарсан бол дахин төлөлгүй бидэнтэй холбогдоно уу.', 'Unable to confirm payment. If charged, please contact us before retrying.')
            : message === 'cancelError' ? t('Нэхэмжлэл цуцлагдсан эсэхийг баталгаажуулж чадсангүй. Төлөв шалгана уу.', 'Unable to confirm invoice cancellation. Check payment status.')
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
        methods={methods} checkout={checkout?.orderId === order.id ? checkout : null}
        files={files} busy={busy} change={changeStatus} pay={pay} artwork={artwork} />)}
    </main>
  )
}
