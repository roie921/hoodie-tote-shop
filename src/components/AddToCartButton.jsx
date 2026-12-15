import { useEffect, useRef, useState } from 'react'
import { ShoppingBag } from 'lucide-react'
import { useCart } from '../hooks/store'
import { useUI } from '../hooks/useUI'
import ProductMockup from './ProductMockup'
import CartFeedback from './CartFeedback'

export default function AddToCartButton({ product, options, getDesign, onAdded, disabled, className }) {
  const { addItem } = useCart()
  const { t } = useUI()
  const dialog = useRef(null)
  const [pending, setPending] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (pending && !dialog.current.open) dialog.current.showModal()
  }, [pending])

  function add(confirmation) {
    const { variant, quantity, color, size } = options
    if (confirmation && (disabled || confirmation.variantId !== variant?.id || confirmation.quantity !== quantity)) {
      dialog.current.close()
      setError(true)
      return
    }
    const design = confirmation ? confirmation.design : getDesign()
    const images = design?.images
    const artwork = images?.front || images?.back ? images : null
    const result = addItem(product, options, artwork, confirmation?.count)
    setError(false)
    if (result.status === 'confirm') {
      setFeedback(null)
      setPending({ count: result.count, variantId: variant.id, quantity, design })
      return
    }
    if (confirmation) dialog.current.close()
    if (result.status !== 'added') return setError(true)
    onAdded?.(design)
    setFeedback({ name: product.name, colorName: color.name, size, quantity })
  }

  const side = pending?.design?.images?.back && !pending.design.images.front ? 'back' : 'front'
  return (
    <>
      <button type="button" className={className} disabled={!options.stock || disabled} onClick={() => add()}>
        <ShoppingBag aria-hidden="true" />
        {t('add')}
      </button>
      {error && <p role="alert">{t('Барааны сонголт, үлдэгдлийг шалгана уу.', 'Check your selection and available stock.')}</p>}
      {feedback && <CartFeedback feedback={feedback} onDismiss={setFeedback} />}
      <dialog className="cart-confirm" ref={dialog} onClose={() => setPending(null)}
        aria-labelledby="cart-confirm-title" aria-describedby="cart-confirm-details">
        {pending && <>
          <h2 id="cart-confirm-title" className="text-xl font-bold">
            {t('Дахин нэмэх үү?', 'Add again?')}
          </h2>
          <p id="cart-confirm-details" className="mt-2 text-stone">
            {t('Та энэ барааг сагсанд аль хэдийн нэмсэн байна.', 'This item is already in your cart.')}
          </p>
          <div className="my-5 flex items-center gap-4 rounded-xl bg-beige p-3">
            <div className="w-16 shrink-0 rounded-lg bg-[var(--studio)] p-1">
              <ProductMockup category={product.category} side={side} color={options.colorId}
                overlay={pending.design?.images?.[side]} alt="" />
            </div>
            <div className="min-w-0 break-words text-sm">
              <strong>{product.name}</strong>
              <p className="text-stone">{[options.color.name, options.size].filter(Boolean).join(' · ')}</p>
              <p className="green font-semibold mt-1">
                {t('Сагсанд', 'In cart')} {pending.count} → {pending.count + pending.quantity} {t('ш', 'pcs')}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn secondary grow" onClick={() => dialog.current.close()}>
              {t('Болих', 'Cancel')}
            </button>
            <button type="button" className="btn primary grow" onClick={() => add(pending)}>
              {t('Дахин нэмэх', 'Add again')}
            </button>
          </div>
        </>}
      </dialog>
    </>
  )
}
