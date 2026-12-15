import { sizes } from '../data/products'
import { useUI } from '../hooks/useUI'
export default function ProductOptions({ product, options: o }) {
  const { t } = useUI()
  return (
    <div className="space-y-6 text-sm">
      <div>
        <p className="font-semibold">
          {t('color')} · <span className="text-stone font-normal capitalize">{o.color.name}</span>
        </p>
        <div className="mt-3 flex gap-4 p-1">
          {product.colors.map((c) => (
            <button
              key={c.id}
              aria-label={c.name}
              title={c.name}
              aria-pressed={c.id === o.colorId}
              onClick={() => o.setColorId(c.id)}
              className="swatch"
              style={{ background: c.hex }}
            />
          ))}
        </div>
      </div>
      {product.category !== 'tote' && (
        <div>
          <p className="font-semibold">{t('size')}</p>
          <div className="flex flex-wrap gap-2 mt-3">
            {sizes.map((s) => (
              <button
                className="chip"
                key={s}
                disabled={!o.availableSizes.includes(s)}
                aria-pressed={s === o.size}
                onClick={() => o.setSize(s)}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <div className="inline-flex border border-sand rounded-xl items-center">
          <button
            className="icon"
            aria-label={t('Хасах', 'Decrease')}
            disabled={o.quantity <= 1}
            onClick={() => o.setQuantity(o.quantity - 1)}
          >
            −
          </button>
          <span className="w-9 text-center count-change" key={o.quantity}>{o.quantity}</span>
          <button
            className="icon"
            aria-label={t('Нэмэх', 'Increase')}
            disabled={o.quantity >= Math.min(99, o.stock)}
            onClick={() => o.setQuantity(o.quantity + 1)}
          >
            +
          </button>
        </div>
        <span className="text-stone">
          {product.preview
            ? t('Жишээ бараа · захиалах боломжгүй', 'Preview only · ordering unavailable')
            : o.stock
              ? t('stock') + ' ' + o.stock
              : t('sold')}
        </span>
      </div>
    </div>
  )
}
