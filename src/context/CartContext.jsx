import { CartContext, useAuth, useProducts } from '../hooks/store'
import { useState, useEffect } from 'react'
const key = 'ag.cart.v2'
function readCart() {
  try {
    const data = JSON.parse(sessionStorage.getItem(key))
    if (Array.isArray(data?.items)) return data
  } catch {
    /* Storage may be disabled. */
  }
  return { items: [], owner: null }
}
export function CartProvider({ children }) {
  const { user, loading } = useAuth()
  const { products } = useProducts()
  const [cart, setCart] = useState(readCart)
  const owner = user?.id || null
  const items = cart.owner && cart.owner !== owner ? [] : cart.items
  if (!loading && cart.owner !== owner) setCart({ owner, items: cart.owner ? [] : cart.items })
  useEffect(() => {
    if (loading || cart.owner !== owner) return
    try {
      sessionStorage.setItem(key, JSON.stringify(cart))
    } catch {
      sessionStorage.removeItem(key)
    }
  }, [owner, cart, loading])
  const change = (fn) =>
    setCart((current) => ({
      owner,
      items: fn(current.owner && current.owner !== owner ? [] : current.items),
    }))
  function addItem(product, options, designImages = null, confirmedCount = 0) {
    const { variant, quantity, colorId, size } = options
    if (
      !variant ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > options.stock ||
      quantity > 99
    )
      return { status: 'unavailable' }
    const matching = items.filter((item) =>
      item.productId === product.id && item.variantId === variant.id &&
      (item.designImages?.front || null) === (designImages?.front || null) &&
      (item.designImages?.back || null) === (designImages?.back || null),
    )
    const count = matching.reduce((total, item) => total + item.quantity, 0)
    if (count !== confirmedCount) {
      return count ? { status: 'confirm', count } : { status: 'unavailable' }
    }
    // Each order line is limited to 99 units. Keep a separate line if necessary.
    const target = matching.find((item) => item.quantity + quantity <= 99)
    if (target) {
      change((list) => list.map((item) =>
        item.id === target.id ? { ...item, quantity: item.quantity + quantity } : item,
      ))
      return { status: 'added' }
    }
    const item = {
      id: crypto.randomUUID(),
      variantId: variant.id,
      productId: product.id,
      price: product.price,
      name: product.name,
      category: product.category,
      colorId,
      size,
      quantity,
      designImages,
      preview: product.preview,
    }
    change((list) => [...list, item])
    return { status: 'added' }
  }
  const rows = items.map((item) => {
    const product = products.find((p) => p.id === item.productId)
    const variant = product?.variants.find((v) => v.id === item.variantId)
    const others = items.reduce(
      (n, i) => n + (i.id !== item.id && i.variantId === item.variantId ? i.quantity : 0),
      0,
    )
    return {
      ...item,
      product,
      variant,
      max: Math.min(99, (variant?.stock_quantity || 0) - others),
      price: product?.price ?? item.price,
      name: product?.name ?? item.name,
      colorName: product?.colors.find((c) => c.id === item.colorId)?.name,
    }
  })
  return (
    <CartContext.Provider
      value={{
        items: rows,
        addItem,
        removeItem: (id) => change((list) => list.filter((i) => i.id !== id)),
        setQuantity: (id, n) =>
          change((list) => list.map((i) => (i.id === id ? { ...i, quantity: n } : i))),
        clear: () => change(() => []),
        totalCount: items.reduce((n, i) => n + i.quantity, 0),
        totalPrice: rows.reduce((n, i) => n + i.price * i.quantity, 0),
        valid: !!rows.length && rows.every((i) => !i.preview && i.quantity <= i.max && i.quantity > 0),
      }}
    >
      {children}
    </CartContext.Provider>
  )
}
