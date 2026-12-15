import { useAuth } from '../hooks/store'
import { useUI } from '../hooks/useUI'
import { Navigate, useLocation } from 'react-router-dom'
import { Fragment } from 'react'

export default function ProtectedRoute({ children, adminOnly = false }) {
  const { user, isAdmin, loading } = useAuth()
  const { t } = useUI()
  const location = useLocation()
  if (loading) return <main className="mx-auto max-w-5xl px-6 py-20">{t('loading')}</main>
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />
  if (adminOnly && !isAdmin)
    return (
      <main className="mx-auto max-w-5xl px-6 py-20">
        <h1 className="text-2xl font-semibold">{t('Хандах эрх хүрэлцэхгүй байна', 'Access denied')}</h1>
        <p className="mt-3 text-stone">
          {t('Энэ хуудсанд зөвхөн админ нэвтэрнэ.', 'Administrators only.')}
        </p>
      </main>
    )
  return <Fragment key={user.id}>{children}</Fragment>
}
