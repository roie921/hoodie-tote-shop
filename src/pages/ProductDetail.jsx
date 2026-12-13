import { useProducts, useCart, useDesigns } from '../hooks/store'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { PenTool, ShoppingBag } from 'lucide-react'
import { useUI } from '../hooks/useUI'
import { formatPrice } from '../utils/format'
import ProductMockup from '../components/ProductMockup'
import ProductOptions from '../components/ProductOptions'
import useProductOptions, { buildOptionsQuery } from '../hooks/useProductOptions'
import NotFound from './NotFound'

export default function ProductDetail() {
  const { productId } = useParams()
  const { getProductById, loading } = useProducts()
  const { t } = useUI()
  const product = getProductById(productId)
  if (loading) return <main className="wrap py-20">{t('loading')}</main>
  return product ? <ProductDetailContent key={product.id} product={product} /> : <NotFound />
}
function ProductDetailContent({ product }) {
  const { t } = useUI()
  const { addItem } = useCart()
  const { designs } = useDesigns()
  const [search] = useSearchParams()
  const options = useProductOptions(product, {
    colorId: search.get('color'),
    size: search.get('size'),
    quantity: search.get('quantity'),
  })
  const [side, setSide] = useState('front')
  const [added, setAdded] = useState(false)
  const design = designs[product.id]
  return (
    <main className="wrap py-9">
      <Link className="more" to="/products">
        ← {t('products')}
      </Link>
      <div className="grid mt-6 gap-9 lg:grid-cols-2 lg:gap-16">
        <div>
          <div className="studio px-[11%] py-7">
            <ProductMockup
              category={product.category}
              side={side}
              color={options.colorId}
              alt={product.name}
              overlay={design?.images[side]}
            />
          </div>
          <div className="flex gap-3 mt-4 justify-center">
            {['front', 'back'].map((k) => (
              <button className="chip" key={k} aria-pressed={side === k} onClick={() => setSide(k)}>
                {t(k)}
              </button>
            ))}
          </div>
        </div>
        <div className="lg:pt-8 space-y-6 max-w-xl">
          <span className="kicker">{t(product.category)}</span>
          <h1 className="title">{product.name}</h1>
          <p className="text-2xl font-medium">{formatPrice(product.price)}</p>
          <p className="text-stone leading-relaxed">{product.description}</p>
          <ProductOptions product={product} options={options} />
          <div className="grid gap-3">
            <Link
              className="btn primary"
              to={`/products/${product.id}/design?${buildOptionsQuery(options)}`}
            >
              <PenTool />
              {design ? t('Загвараа засах', 'Edit design') : t('custom')}
            </Link>
            <button
              className="btn secondary"
              disabled={!options.stock}
              onClick={() => setAdded(addItem(product, options, design?.images))}
            >
              <ShoppingBag />
              {t('add')}
            </button>
          </div>
          {added && (
            <p role="status">
              {t('added')}{' '}
              <Link to="/cart" className="more">
                {t('cart')} →
              </Link>
            </p>
          )}
        </div>
      </div>
    </main>
  )
}
