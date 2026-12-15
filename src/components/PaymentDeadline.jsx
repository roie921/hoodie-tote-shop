import { useEffect, useState } from 'react'
import { Clock3 } from 'lucide-react'
import { useUI } from '../hooks/useUI'

export default function PaymentDeadline({ deadline, children }) {
  const { t } = useUI()
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!deadline) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [deadline])
  if (!deadline) return children
  const left = Math.max(0, Math.ceil((Date.parse(deadline) - now) / 1000))
  const display = [Math.floor(left / 60), left % 60].map((n) => String(n).padStart(2, '0')).join(':')
  return (
    <>
      <div className="flex items-center gap-2 text-sm text-stone">
        <Clock3 size={16} />
        {left ? <>{t('Төлбөр хийх хугацаа', 'Time left to pay')} <strong className="tabular-nums green">{display}</strong></>
          : t('Төлбөрийн хугацаа дууслаа.', 'Payment time has expired.')}
      </div>
      {!!left && children}
    </>
  )
}
