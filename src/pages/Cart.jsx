import { useCart } from '../hooks/store'
import { useState } from 'react'
import { useUI } from '../hooks/useUI'
import { Link } from 'react-router-dom'
import { Trash2 } from 'lucide-react'
import ProductMockup from '../components/ProductMockup'
import CartFeedback from '../components/CartFeedback'
import { formatPrice } from '../utils/format'
import { primaryButton } from '../utils/styles'

function Cart() {
  const { t } = useUI()
  const { items, removeItem, totalPrice, valid, setQuantity } = useCart()
  const [removed, setRemoved] = useState(null)
  const feedback = removed && <CartFeedback key={removed.id} feedback={removed} onDismiss={setRemoved} />

  if (items.length === 0) {
    return (
      <main className="mx-auto max-w-7xl px-6 py-24 text-center">
        {feedback}
        <h1 className="text-3xl font-semibold">{t('Таны сагс хоосон байна', 'Your cart is empty')}</h1>
        <Link to="/products" className={`mt-8 inline-block ${primaryButton}`}>
          {t('browse')}
        </Link>
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-4xl px-6 py-14">
      {feedback}
      <h1 className="text-3xl font-semibold">{t('cart')}</h1>

      <ul className="mt-8 divide-y divide-sand border-y border-sand">
        {items.map((item) => {
          // Show a thumbnail for each side that has a custom design.
          const designSides = item.designImages
            ? ['front', 'back'].filter((side) => item.designImages[side])
            : []
          const thumbnails = designSides.length > 0 ? designSides : ['front']

          return (
            <li key={item.id} className="flex flex-wrap items-center gap-6 py-6">
              <div className="flex gap-2">
                {thumbnails.map((side) => (
                  <div key={side} className="w-20 rounded-lg bg-beige p-1">
                    <ProductMockup
                      category={item.category}
                      color={item.colorId}
                      side={side}
                      overlay={item.designImages ? item.designImages[side] : null}
                      alt={item.name}
                    />
                  </div>
                ))}
              </div>

              <div className="min-w-48 flex-1">
                <Link className="font-medium" to={'/products/' + item.productId}>
                  {item.name}
                </Link>
                <div className="flex items-center gap-2">
                  <button
                    aria-label={t('Хасах', 'Decrease')}
                    className="icon"
                    disabled={item.quantity <= 1}
                    onClick={() => setQuantity(item.id, item.quantity - 1)}
                  >
                    −
                  </button>
                  <span className="count-change" key={item.quantity}>{item.quantity}</span>
                  <button
                    className="icon"
                    aria-label={t('Нэмэх', 'Increase')}
                    disabled={item.quantity >= item.max}
                    onClick={() => setQuantity(item.id, item.quantity + 1)}
                  >
                    +
                  </button>
                </div>
                {item.preview || item.quantity > item.max ? (
                  <p className="text-sm text-stone">
                    {item.preview
                      ? t('Жишээ бараа · захиалах боломжгүй', 'Preview only · cannot order')
                      : t('Үлдэгдэл хүрэлцэхгүй', 'Insufficient stock')}
                  </p>
                ) : null}
                <p className="mt-1 text-sm text-stone">
                  {t('color')} · {item.colorName}
                  {item.size && ` · ${t('size')} ${item.size}`}
                </p>
                {item.designImages && (
                  <p className="mt-1 text-sm text-stone">{t('Өөрийн загвартай', 'Custom print')}</p>
                )}
              </div>

              <div className="text-right">
                <p className="font-medium">{formatPrice(item.price * item.quantity)}</p>
                <button
                  type="button"
                  onClick={() => {
                    const { id, name, colorName, size, quantity } = item
                    removeItem(id)
                    setRemoved({ id, name, colorName, size, quantity, removed: true })
                  }}
                  className="icon trash mt-2"
                  aria-label={t('remove') + ' · ' + item.name}
                  title={t('remove')}
                >
                  <Trash2 aria-hidden="true" />
                </button>
              </div>
            </li>
          )
        })}
      </ul>

      <div className="mt-8 flex items-center justify-between text-lg">
        <span>{t('total')}</span>
        <span className="font-semibold count-change" key={totalPrice}>{formatPrice(totalPrice)}</span>
      </div>
      <div className="mt-6 flex flex-wrap justify-between items-center gap-4">
        <Link to="/products" className="more">
          ← {t('browse')}
        </Link>
        {valid && (
          <Link className="btn primary" to="/checkout">
            {t('checkout')} →
          </Link>
        )}
      </div>
    </main>
  )
}

export default Cart
