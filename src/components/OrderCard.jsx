import { useState } from 'react'
import { QrCode, Trash2, Check, ChevronDown, Download, ArrowRight } from 'lucide-react'
import { useUI } from '../hooks/useUI'
import { colors, productLabel } from '../data/products'
import { formatPrice } from '../utils/format'
import { stages } from '../data/orders'
import { Link } from 'react-router-dom'
import PaymentDeadline from './PaymentDeadline'

function Progress({ order }) {
  const { t, lang } = useUI()
  const step = stages.indexOf(order.status)
  const dates = [order.created_at, order.paid_at, order.completed_at]
  if (step < 0) return null
  return (
    <ol className="order-progress" aria-label={t('Захиалгын явц', 'Order progress')}>
      {stages.map((key, index) => (
        <li key={key} className={index <= step ? 'reached' : ''} aria-current={step === index ? 'step' : undefined}>
          <span>{index < step || order.status === 'completed' ? <Check size={13} /> : index + 1}</span>
          {index === 0 ? t('Захиалсан', 'Ordered') : t(key)}
          {dates[index] && <time dateTime={dates[index]}>{new Date(dates[index]).toLocaleDateString(
            lang === 'mn' ? 'mn-MN' : 'en-GB', { month: '2-digit', day: '2-digit' })}</time>}
        </li>
      ))}
    </ol>
  )
}

export default function OrderCard({ order: o, admin, files, busy, change, artwork }) {
  const { t, lang } = useUI()
  const [confirm, setConfirm] = useState(false)
  const pending = o.status === 'pending' && !o.paid_at
  const number = '#' + o.id.slice(0, 8)
  const identity = (
    <span className="flex flex-1 flex-wrap items-center gap-x-3">
      <strong>{number}</strong>
      <time className="text-stone text-sm" dateTime={o.created_at}>
        {new Date(o.created_at).toLocaleDateString(lang === 'mn' ? 'mn-MN' : 'en-GB')}
      </time>
    </span>
  )
  const status = <span className={'order-tag ' + o.status}>{t(o.status)}</span>
  const details = <OrderDetails order={o} files={files} artwork={artwork} />

  if (!admin && (o.paid_at || o.status === 'processing' || o.status === 'completed')) {
    return (
      <article className="panel confirmed-order">
        <details>
          <summary>
            {identity}
            <span className="order-overview">
              {status}
              <strong>{formatPrice(o.total_price)}</strong>
            </span>
            <span className="order-toggle">
              <span className="show-label">{t('Дэлгэрэнгүй', 'Details')}</span>
              <span className="hide-label">{t('Хураах', 'Collapse')}</span>
              <ChevronDown size={18} aria-hidden="true" />
            </span>
          </summary>
          <div className="space-y-5 pt-5 border-t border-sand">{details}</div>
        </details>
      </article>
    )
  }

  return (
    <article className="panel space-y-5">
      <header className="flex items-center gap-x-3 gap-y-2">
        {identity}
        {status}
        {pending && 'expires_at' in o && <button className="icon trash" disabled={busy}
          aria-label={t('cancelOrder') + ' ' + number} title={t('cancelOrder')}
          aria-expanded={confirm} onClick={() => setConfirm(!confirm)}>
          <Trash2 aria-hidden="true" />
        </button>}
      </header>
      {confirm && pending && (
        <div className="p-4 rounded-xl bg-beige" role="group" aria-label={t('cancelOrder')}>
          <p className="text-sm">{t('Захиалгаа цуцлах уу? Захиалга шууд устна. Хадгалсан загварууд хэвээр үлдэнэ.', 'Cancel this order? It will be deleted immediately. Your saved designs will stay available.')}</p>
          {o.payments?.some((p) => p.status === 'pending') && (
            <p className="text-sm mt-2">{t('Цуцалсны дараа өмнөх QR кодоор төлбөр бүү хийгээрэй.', 'Do not pay with the previous QR code after cancelling.')}</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn bg-red-700 text-white" disabled={busy}
              onClick={async () => { await change(o.id, 'cancelled'); setConfirm(false) }}>
              {t('Тийм, цуцлах', 'Yes, cancel')}
            </button>
            <button className="btn secondary" onClick={() => setConfirm(false)}>{t('Буцах', 'Go back')}</button>
          </div>
        </div>
      )}
      {details}
      {pending && !confirm && (
        <PaymentDeadline deadline={o.expires_at}>
          {!admin && o.request_id && o.total_price > 0 &&
            <Link className="btn primary" to={'/orders/' + o.id + '/payment'}>
              <QrCode />{t('QPay төлбөр', 'Pay with QPay')}
            </Link>}
        </PaymentDeadline>
      )}
      {admin && o.status === 'processing' && <button className="btn primary" disabled={busy}
        onClick={() => { if (window.confirm(number + ' → ' + t('completed') + '?')) change(o.id, 'completed') }}>
        {t('Захиалга дуусгах', 'Complete order')}<ArrowRight />
      </button>}
    </article>
  )
}

function OrderDetails({ order: o, files, artwork }) {
  const { t, lang } = useUI()
  return (
    <>
      <Progress order={o} />
      <p className="text-sm break-words">
        {o.recipient_name} · <a className="green font-medium" href={'tel:' + o.phone}>{o.phone}</a>
      </p>
      {(o.note || o.address) && (
        <div className="rounded-xl bg-beige px-4 py-3 text-sm">
          <p className="font-semibold">{t('Захиалгын дэлгэрэнгүй мэдээлэл', 'Order details')}</p>
          <p className="mt-1 whitespace-pre-wrap break-words">{o.note || o.address}</p>
        </div>
      )}
      <div className="space-y-3">
        {o.order_items.map((i) => {
          const art = files.find((f) => f.line_id === i.id)
          return (
            <div className="flex gap-3 justify-between text-sm" key={i.id}>
              <div className="min-w-0 break-words">
                <p className="font-medium">{productLabel((lang === 'en' && i.products?.name_en) || i.product_name)}</p>
                <span className="text-stone">{lang === 'en' ? Object.keys(colors).find((key) => colors[key][0] === i.color_name) || i.color_name : i.color_name}
                  {' '}{i.size} × {i.quantity}</span>
                {['front','back'].map((side) => art?.[side + '_path'] &&
                  <button key={side} className="more ml-3" onClick={() => artwork(art[side + '_path'])}>
                    <Download />{t(side)}
                  </button>)}
              </div>
              <span>{formatPrice(i.quantity * i.unit_price)}</span>
            </div>
          )
        })}
      </div>
      <div className="flex justify-between items-center gap-3 pt-4 border-t border-sand">
        <span className="text-sm">{o.paid_at ? t('paid') : t('total')}</span>
        <strong className="text-lg">{formatPrice(o.total_price)}</strong>
      </div>
    </>
  )
}
