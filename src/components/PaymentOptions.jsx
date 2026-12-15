import { ExternalLink, QrCode, WalletCards } from 'lucide-react'
import { useUI } from '../hooks/useUI'
import { formatPrice } from '../utils/format'

function InvoicePanel({ checkout, amount }) {
  const { t, lang } = useUI()
  const { image, url, banks } = checkout.details
  const provider = checkout.provider === 'botxon' ? 'Botxon' : 'QPay'
  return (
    <section aria-label={provider + ' ' + t('нэхэмжлэл', 'invoice')}
      className="grid gap-4 rounded-2xl border border-sand p-4 sm:grid-cols-[auto_1fr] sm:items-center">
      {image && <img className="w-52 max-w-full justify-self-center rounded-xl bg-white p-3"
        src={'data:image/png;base64,' + image} alt={provider + ' QR · ' + formatPrice(amount)} />}
      <div className="min-w-0 space-y-3">
        <h3 className="font-semibold">{provider} · {formatPrice(amount)}</h3>
        {checkout.sandbox && <p className="text-sm font-semibold">
          {t('Туршилтын нэхэмжлэл. Бодит төлбөр хийхгүй.', 'Sandbox invoice. No real payment.')}
        </p>}
        <p className="text-sm text-stone">
          {image ? t('Банкны апп-аар QR кодыг уншуулна уу.', 'Scan the QR code with your banking app.')
            : t('Банкны апп сонгоно уу.', 'Select a banking app.')}
        </p>
        {url && <a className="btn primary" href={url} target="_blank" rel="noopener noreferrer">
          {t('QPay нээх', 'Open QPay')}<ExternalLink size={16} />
        </a>}
        {banks.length > 0 && <details className="text-sm">
          <summary className="cursor-pointer font-semibold py-2">{t('Банкны апп сонгох', 'Choose a banking app')}</summary>
          <div className="mt-2 grid grid-cols-2 gap-2 max-h-52 overflow-y-auto">
            {banks.map(({ name, description, link }, index) =>
              <a className="rounded-lg px-3 py-3 bg-beige break-words hover:underline" key={index} href={link} rel="noreferrer">
                {lang === 'mn' && description ? description : name}
              </a>)}
          </div>
        </details>}
      </div>
    </section>
  )
}

export default function PaymentOptions({ order, pay, busy, methods, checkout }) {
  const { t } = useUI()
  const current = order.payments?.find((row) => row.status !== 'failed')
  const locked = current?.provider || checkout?.provider
  const creating = current?.status === 'creating' && !checkout
  const supported = (key) => methods?.[key] && (!locked || locked === key)
  return (
    <div className="space-y-3">
      {checkout && <InvoicePanel checkout={checkout} amount={order.total_price} />}
      {!checkout && !locked && <p className="text-sm font-semibold">{t('Төлбөрийн хэлбэр', 'Payment method')}</p>}
      {creating && <p className="text-sm text-stone" role="status">
        {t('Нэхэмжлэл үүсэж байна. Давхар төлбөр бүү хийгээрэй.', 'Invoice in progress. Please avoid paying twice.')}
      </p>}
      <div className="flex flex-wrap gap-3">
        {!checkout && (!locked || locked === 'qpay') &&
          <button disabled={busy || !supported('qpay') || creating} className="btn primary"
            onClick={() => pay(order.id, 'invoice', 'qpay')}>
            <QrCode size={17} />{t('QPay төлбөр', 'Pay via QPay')}
            {methods?.sandbox && t(' (туршилт)', ' (test)')}
          </button>}
        {!checkout && (!locked || locked === 'botxon') &&
          <button disabled={busy || !supported('botxon') || creating} className={methods?.qpay && !locked ? 'btn secondary' : 'btn primary'}
            onClick={() => pay(order.id, 'invoice', 'botxon')}>
            <WalletCards size={17} />{t('Botxon төлбөр', 'Pay via Botxon')}
          </button>}
        {locked && <button disabled={busy || !supported(locked)} className="btn secondary"
          onClick={() => pay(order.id, 'status')}>{t('Төлбөр шалгах', 'Check payment')}</button>}
      </div>
      {methods && !supported('qpay') && !supported('botxon') &&
        <p className="text-sm text-stone">{t('Онлайн төлбөр одоогоор идэвхгүй байна.', 'Online payments are currently unavailable.')}</p>}
      {methods && !locked && methods.qpay !== methods.botxon && <p className="text-sm text-stone">
        {methods.qpay ? 'Botxon' : 'QPay'} {t('түр идэвхгүй байна.', 'is currently unavailable.')}
      </p>}
    </div>
  )
}
