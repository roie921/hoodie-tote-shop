import { useCart, useAuth, useProducts } from '../hooks/store'
import { useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useUI } from '../hooks/useUI'
import { supabase } from '../lib/supabaseClient'
import { formatPrice } from '../utils/format'

async function prepareLine(item, userId, request) {
  const line = { variant_id: item.variantId, quantity: item.quantity, price: item.price }
  for (const side of ['front', 'back']) {
    const image = item.designImages?.[side]
    if (!image) continue
    if (!image.startsWith('data:image/png;base64,')) throw new Error('Invalid artwork')
    const blob = await (await fetch(image)).blob()
    const path = `${userId}/orders/${request}/${item.id}-${side}.png`
    const { error } = await supabase.storage
      .from('custom-designs')
      .upload(path, blob, { contentType: 'image/png', upsert: false })
    if (
      error &&
      error.error !== 'Duplicate' &&
      error.code !== 'Duplicate' &&
      String(error.statusCode) !== '409'
    )
      throw error
    line[side] = path
  }
  return line
}
export default function Checkout() {
  const { user, profile } = useAuth()
  const { items, valid, clear, totalPrice } = useCart()
  const { refreshProducts, loading, legacy } = useProducts()
  const { t } = useUI()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [feedback, setFeedback] = useState('')
  async function submit(event) {
    event.preventDefault()
    if (legacy || !valid || busy) return
    const data = new FormData(event.currentTarget)
    if (
      !data.get('name').trim() ||
      !/^\+?[0-9]{8,15}$/.test(data.get('phone').replaceAll(' ', ''))
    )
      return setFeedback(
        t('Нэр, утасны дугаараа шалгана уу.', 'Check your name and phone number.'),
      )
    setFeedback('')
    setBusy(true)
    setError(false)
    try {
      const fingerprint = JSON.stringify([user.id, ...items.map((i) => [i.id, i.quantity, i.price])])
      const previous = JSON.parse(sessionStorage.getItem('ag.request') || 'null')
      const request = previous?.fingerprint === fingerprint ? previous.request : crypto.randomUUID()
      sessionStorage.setItem('ag.request', JSON.stringify({ fingerprint, request }))
      const lines = []
      for (const item of items) lines.push(await prepareLine(item, user.id, request))
      const { data: orderId, error: issue } = await supabase.rpc('place_order', {
        request_key: request,
        recipient: data.get('name'),
        contact: data.get('phone').replaceAll(' ', ''),
        // Existing API argument retained for deployed clients. Notes are stored in orders.note.
        delivery: data.get('details').trim(),
        lines,
      })
      if (issue) {
        if (issue.message === 'Checkout cancelled') sessionStorage.removeItem('ag.request')
        throw issue
      }
      if (!orderId) throw new Error('Missing order ID')
      clear()
      sessionStorage.removeItem('ag.request')
      navigate('/orders/' + orderId + '/payment', { replace: true })
    } catch {
      setError(true)
    } finally {
      setBusy(false)
      refreshProducts()
    }
  }
  if (loading) return <main className="wrap py-16">{t('loading')}</main>
  return (
    <main className="wrap py-12">
      <Link className="more" to="/cart">
        ← {t('cart')}
      </Link>
      <div className="grid lg:grid-cols-2 mt-6 gap-8">
        <form onSubmit={submit} className="space-y-5">
          <h1 className="title">{t('checkout')}</h1>
          <label className="block">
            {t('name')}
            <input
              required
              name="name"
              defaultValue={profile?.full_name}
              maxLength={100}
              pattern=".*\S.*"
              className="field mt-2"
            />
          </label>
          <label className="block">
            {t('phone')}
            <input
              required
              type="tel"
              name="phone"
              defaultValue={profile?.phone}
              pattern="[+]?[0-9 ]{8,20}"
              className="field mt-2"
            />
          </label>
          <label className="block">
            {t('Захиалгын дэлгэрэнгүй мэдээлэл', 'Order details')}
            <span className="ml-2 text-sm text-stone">{t('(заавал биш)', '(optional)')}</span>
            <textarea maxLength={500} name="details" className="field mt-2" rows={4}
              placeholder={t('Хэвлэл, загвартай холбоотой нэмэлт хүсэлтээ бичээрэй.', 'Add any notes about the print or design.')} />
          </label>
          {legacy && (
            <p role="status">
              {t('Захиалга одоогоор идэвхгүй байна.', 'Checkout is currently unavailable.')}
            </p>
          )}
          {feedback && <p role="alert">{feedback}</p>}
          {(!valid || error) && (
            <p role="alert">
              {t(
                'Захиалга баталгаажаагүй. Сагс, үлдэгдэл болон захиалгын мэдээллээ шалгаад дахин оролдоно уу.',
                'Order not confirmed. Check your cart, availability and order details before retrying.',
              )}
            </p>
          )}
          <button className="btn primary w-full" disabled={legacy || !valid || busy}>
            {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            {busy ? t('Захиалгыг илгээж байна…', 'Submitting order…') : t('Төлбөр төлөх', 'Continue to payment')}
          </button>
        </form>
        <aside className="panel space-y-5 h-fit">
          {items.map((i) => (
            <p key={i.id} className="flex justify-between gap-3">
              {i.name} · {i.colorName} {i.size} × {i.quantity}
              <span>{formatPrice(i.price * i.quantity)}</span>
            </p>
          ))}
          <p className="border-t border-sand pt-5 font-semibold flex justify-between">
            {t('total')}
            <span>{formatPrice(totalPrice)}</span>
          </p>
          <p className="text-stone text-sm">
            {t(
              '20 минутын дотор төлбөрөө хийнэ үү. Хугацаа дуусвал төлөгдөөгүй захиалга автоматаар устна.',
              'Pay within 20 minutes. Unpaid orders are automatically removed when time runs out.',
            )}
          </p>
        </aside>
      </div>
    </main>
  )
}
