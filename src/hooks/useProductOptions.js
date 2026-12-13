import { useCart } from '../hooks/store'
import { useState } from 'react'
import { sizes } from '../data/products'

export default function useProductOptions(product, initial = {}) {
  const { items } = useCart()
  const [wanted, setColorId] = useState(initial.colorId)
  const [wantedSize, setSize] = useState(initial.size || 'M')
  const [amount, setQuantity] = useState(() => {
    const n = Number(initial.quantity)
    return Number.isInteger(n) && n >= 1 && n <= 99 ? n : 1
  })
  const available = (v) =>
    v.stock_quantity - items.reduce((n, i) => n + (i.variantId === v.id ? i.quantity : 0), 0)
  const color =
    product.colors.find((c) => c.id === wanted) ||
    product.colors.find((c) => product.variants.some((v) => v.color_key === c.id && available(v) > 0)) ||
    product.colors[0]
  const variants = product.variants.filter((v) => v.color_key === color.id)
  const availableSizes = sizes.filter((s) => variants.some((v) => v.size === s && available(v) > 0))
  const size =
    product.category === 'tote'
      ? null
      : availableSizes.includes(wantedSize)
        ? wantedSize
        : availableSizes[0]
  const variant = variants.find((v) => v.size === size)
  const stock = variant ? Math.max(0, available(variant)) : 0
  return {
    color,
    colorId: color.id,
    setColorId,
    size,
    setSize,
    availableSizes,
    variant,
    stock,
    quantity: Math.max(1, Math.min(amount, stock, 99)),
    setQuantity,
  }
}
export function buildOptionsQuery(options) {
  const params = new URLSearchParams({
    color: options.colorId,
    quantity: String(options.quantity),
  })
  if (options.size) {
    params.set('size', options.size)
  }
  return params.toString()
}
