import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, CheckCircle2, ExternalLink, LoaderCircle, RefreshCw } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { useUI } from '../hooks/useUI'
import { useAuth } from '../hooks/store'
import { paymentRequest } from '../lib/payments'
import { paymentBanks } from '../data/paymentBanks'
import { formatPrice } from '../utils/format'
import PaymentDeadline from '../components/PaymentDeadline'
import BankApps from '../components/BankApps'
import './Payment.css'

export default function Payment() {
  const { orderId } = useParams()
  const { user } = useAuth()
  return <OrderPayment key={user.id + orderId} orderId={orderId} />
}

function OrderPayment({ orderId }) {
  const { t } = useUI()
  const [state, setState] = useState('loading')
  const [invoice, setInvoice] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function openInvoice() {
      try {
        const response = await paymentRequest('invoice', orderId, signal)
        if (signal.aborted) return
        if (response.status === 503 || !response.headers.get('content-type')?.includes('application/json'))
          return setState('disabled')
        const data = await response.json()
        if (signal.aborted) return
        if (response.status === 429) return setState('busy')
        if (data.error === 'creating') return setState('creating')
        if ([404, 409].includes(response.status)) return setState('closed')
        if (!response.ok) return setState('error')
        if (data.paid) return setState('paid')
        const { image, url, banks: links } = data.botxon || data
        const banks = paymentBanks(links)
        if (!image && !url && !banks.length) return setState('error')
        setInvoice({ amount: data.amount, expiresAt: data.expiresAt, image, url, banks })
        setState('pending')
      } catch {
        if (!signal.aborted) setState('error')
      }
    }
    openInvoice()
    return () => controller.abort()
  }, [orderId, attempt])

  const messages = {
    loading: t('Нэхэмжлэл бэлдэж байна…', 'Preparing your invoice…'),
    paid: t('Төлбөр амжилттай төлөгдлөө.', 'Payment received.'),
    disabled: t('Онлайн төлбөр одоогоор идэвхгүй байна.', 'Online payment is temporarily unavailable.'),
    closed: t('Захиалга олдсонгүй эсвэл төлбөрийн хугацаа дууссан байна.', 'Order unavailable or payment period expired.'),
    failed: t('Нэхэмжлэл хүчингүй болсон байна.', 'This invoice is no longer valid.'),
    creating: t('Нэхэмжлэл үүсэж байна. Түр хүлээгээд дахин шалгана уу.', 'Your invoice is being created. Check again shortly.'),
    busy: t('Нэг минутын дараа дахин оролдоно уу.', 'Please try again in a minute.'),
    error: t('Нэхэмжлэлийг нээж чадсангүй. Дахин захиалга өгөх шаардлагагүй.', 'Unable to open the invoice. You do not need to reorder.'),
  }
  return (
    <main className="payment-page">
      <Link className="more" to="/orders"><ArrowLeft />{t('myOrders')}</Link>
      <div className="flex flex-wrap items-center gap-3 justify-between mt-5 mb-6">
        <h1 className="title">{t('QPay төлбөр', 'QPay payment')}</h1>
        <span className="text-sm text-stone">{t('Захиалга', 'Order')} #{orderId.slice(0, 8)}</span>
      </div>
      {state === 'pending' ?
        <PaymentDeadline deadline={invoice.expiresAt}>
          <Invoice orderId={orderId} invoice={invoice} onChange={setState} />
        </PaymentDeadline> :
        <div className="panel flex flex-col items-center text-center gap-5" role="status">
          {state === 'loading' && <LoaderCircle className="green animate-spin" aria-hidden="true" />}
          {state === 'paid' && <CheckCircle2 className="green" size={48} aria-hidden="true" />}
          <p>{messages[state]}</p>
          {['paid', 'closed'].includes(state) ? <Link className="btn primary" to="/orders">{t('myOrders')}</Link> :
            state !== 'loading' && <button className="btn primary" onClick={() => {
              setState('loading')
              setAttempt((value) => value + 1)
            }}>{t('retry')}</button>}
        </div>}
    </main>
  )
}

function Invoice({ orderId, invoice, onChange }) {
  const { t } = useUI()
  const { image, banks, url } = invoice
  const [notice, setNotice] = useState('')
  const [checking, setChecking] = useState(false)
  const inFlight = useRef(null)

  const check = useCallback(async (manual = false) => {
    if (inFlight.current || (!manual && document.hidden)) return
    const controller = new AbortController()
    inFlight.current = controller
    if (manual) setChecking(true)
    try {
      const response = await paymentRequest('status', orderId, controller.signal)
      if (controller.signal.aborted) return
      if ([404, 409].includes(response.status)) return onChange('closed')
      if (!response.ok) throw new Error('Status unavailable')
      const result = await response.json()
      if (controller.signal.aborted) return
      if (result.paid) return onChange('paid')
      if (result.failed) return onChange('failed')
      if (manual) setNotice('pending')
    } catch {
      if (manual && !controller.signal.aborted) setNotice('error')
    } finally {
      if (inFlight.current === controller) inFlight.current = null
      if (manual && !controller.signal.aborted) setChecking(false)
    }
  }, [orderId, onChange])

  useEffect(() => {
    const refresh = () => check()
    const timer = setInterval(refresh, 15000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
      inFlight.current?.abort()
    }
  }, [check])

  return (
    <div className={'payment-content' + (banks.length ? '' : ' qr-only')}>
      <section className="panel flex flex-col gap-4 items-center text-center">
        <div>
          <p className="text-sm text-stone mb-1">{t('Төлөх дүн', 'Amount due')}</p>
          <strong className="text-3xl tracking-tight">{formatPrice(invoice.amount)}</strong>
        </div>
        {image && <>
          <img className="payment-qr" src={'data:image/png;base64,' + image}
            alt={'QPay QR · ' + formatPrice(invoice.amount)} />
          <p className="text-sm text-stone">{t('Банкны апп-аараа QR кодыг уншуулна уу.', 'Scan this QR code with your banking app.')}</p>
        </>}
        {url && <a className="btn primary w-full" href={url} target="_blank" rel="noopener noreferrer">
          {t('QPay нээх', 'Open QPay')}<ExternalLink size={16} />
        </a>}
        <button className="btn secondary w-full" disabled={checking} onClick={() => check(true)}>
          <RefreshCw className={checking ? 'animate-spin' : ''} />{t('Төлбөр шалгах', 'Check payment')}
        </button>
        {notice && <p role="status" className="text-sm text-stone">{notice === 'pending'
          ? t('Төлбөр хараахан баталгаажаагүй байна.', 'Payment is still pending.')
          : t('Төлбөр шалгаж чадсангүй. Мөнгө хасагдсан бол дахин төлөлгүй бидэнтэй холбогдоно уу.', 'Unable to verify payment. If charged, contact us before retrying.')}</p>}
      </section>
      {banks.length > 0 && <BankApps banks={banks} />}
    </div>
  )
}
