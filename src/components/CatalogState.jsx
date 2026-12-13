import { useProducts } from '../hooks/store'
import { useUI } from '../hooks/useUI'
export default function CatalogState() {
  const { loading, error, products, refreshProducts } = useProducts()
  const { t } = useUI()
  if (loading)
    return (
      <div role="status" className="animate-pulse p-8 rounded-xl bg-beige">
        {t('loading')}
      </div>
    )
  if (error)
    return (
      <p role="alert" className="text-sm text-stone mb-4">
        {t(
          'Сүлжээний алдаа. Жишээ бүтээгдэхүүн үзүүлж байна.',
          'Catalog unavailable. Showing previews only.',
        )}{' '}
        <button className="underline" onClick={refreshProducts}>
          {t('retry')}
        </button>
      </p>
    )
  if (!products.length) return <p>{t('Бүтээгдэхүүн алга.', 'No products available.')}</p>
  return null
}
