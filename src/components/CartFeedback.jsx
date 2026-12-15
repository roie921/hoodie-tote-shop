import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Trash2, X } from 'lucide-react'
import { useUI } from '../hooks/useUI'

export default function CartFeedback({ feedback, onDismiss }) {
  const { t } = useUI()
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  useEffect(() => {
    if (hovered || focused) return
    const timer = setTimeout(() => onDismiss(null), 5000)
    return () => clearTimeout(timer)
  }, [feedback, hovered, focused, onDismiss])

  const { removed, name, colorName, size, quantity } = feedback
  return (
    <div className="cart-feedback" onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)} onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}>
      <span className="cart-symbol" aria-hidden="true">
        {removed ? <Trash2 size={18} /> : <Check size={20} strokeWidth={3} />}
      </span>
      <div className="min-w-0 flex-1">
        <div role="status" aria-atomic="true">
          <strong>{removed ? t('Сагснаас хаслаа.', 'Removed from cart.') : t('added')}</strong>
          <p className="text-sm text-stone break-words">
            {[name, colorName, size].filter(Boolean).join(' · ')} × {quantity}
          </p>
        </div>
        {!removed && <Link className="more mt-1" to="/cart">{t('Сагс харах', 'View cart')} →</Link>}
      </div>
      <button type="button" className="icon" aria-label={t('Хаах', 'Close')} onClick={() => onDismiss(null)}>
        <X size={17} />
      </button>
    </div>
  )
}
