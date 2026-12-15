import { lazy, Suspense } from 'react'
import { useUI } from './hooks/useUI'
import { Routes, Route } from 'react-router-dom'
import Layout from './components/Layout'
import Home from './pages/Home'
import Products from './pages/Products'
import ProductDetail from './pages/ProductDetail'

import Cart from './pages/Cart'
import Auth from './pages/Auth'

import ProtectedRoute from './components/ProtectedRoute'
import NotFound from './pages/NotFound'

const DesignEditor = lazy(() => import('./pages/DesignEditor'))
const AdminProducts = lazy(() => import('./pages/AdminProducts'))
const Checkout = lazy(() => import('./pages/Checkout'))
const Payment = lazy(() => import('./pages/Payment'))
const Orders = lazy(() => import('./pages/Orders'))
const Profile = lazy(() => import('./pages/Profile'))
const SavedDesigns = lazy(() => import('./pages/SavedDesigns'))
export default function App() {
  const { t } = useUI()
  return (
    <Suspense fallback={<p className="wrap py-20">{t('loading')}</p>}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Home />} />
          <Route path="/products" element={<Products />} />
          <Route path="/products/:productId" element={<ProductDetail />} />
          <Route path="/products/:productId/design" element={<DesignEditor />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/login" element={<Auth mode="login" />} />
          <Route path="/register" element={<Auth mode="register" />} />
          <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="/profile/designs" element={<ProtectedRoute><SavedDesigns /></ProtectedRoute>} />
          <Route
            path="/admin/products"
            element={
              <ProtectedRoute adminOnly>
                <AdminProducts />
              </ProtectedRoute>
            }
          />
          <Route
            path="/checkout"
            element={
              <ProtectedRoute>
                <Checkout />
              </ProtectedRoute>
            }
          />
          <Route path="/orders/:orderId/payment" element={<ProtectedRoute><Payment /></ProtectedRoute>} />
          <Route
            path="/orders"
            element={
              <ProtectedRoute>
                <Orders />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/orders"
            element={
              <ProtectedRoute adminOnly>
                <Orders admin />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
