import { NavLink } from 'react-router-dom'
import { UserRound, Palette, Package, Boxes } from 'lucide-react'
import { useUI } from '../hooks/useUI'

export default function AccountNav({ admin = false }) {
  const { t } = useUI()
  const links = admin
    ? [['/admin/products', 'products', Boxes], ['/admin/orders', 'orders', Package]]
    : [['/profile', 'profile', UserRound], ['/profile/designs', 'designs', Palette], ['/orders', 'myOrders', Package]]
  return (
    <nav className="account-nav" aria-label={admin ? t('admin') : t('profile')}>
      {links.map(([to, label, Icon]) => (
        <NavLink end key={to} to={to}>
          <Icon size={18} aria-hidden="true" />
          {t(label)}
        </NavLink>
      ))}
    </nav>
  )
}
