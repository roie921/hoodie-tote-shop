import { useCart, useAuth } from '../hooks/store'
import { useState } from 'react'
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom'
import { Menu, X, Moon, Sun, ShoppingBag, UserRound, Globe, LogOut } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'
import { useUI } from '../hooks/useUI'

export default function Navbar() {
  const [open, setOpen] = useState(false)
  const { totalCount } = useCart()
  const { user, isAdmin } = useAuth()
  const navigate = useNavigate()
  const { pathname, hash } = useLocation()
  const { lang, setLang, dark, setDark, t } = useUI()
  const close = () => setOpen(false)
  async function logout() {
    const { error } = await supabase.auth.signOut()
    if (error) return window.alert(t('error'))
    close()
    navigate('/')
  }
  const links = (
    <>
      {['home', 'products', 'album', 'about', 'contact'].map((key, i) => {
        const url = i === 0 ? '/' : i === 1 ? '/products' : '/#' + key
        return (
          <Link
            key={key}
            to={url}
            onClick={close}
            className={
              url === pathname + hash || (i === 1 && pathname.startsWith('/products/')) ? 'current' : ''
            }
          >
            {t(key)}
          </Link>
        )
      })}
      {isAdmin && (
        <NavLink to="/admin/products" onClick={close}>
          {t('admin')}
        </NavLink>
      )}
    </>
  )
  return (
    <header className="topbar">
      <div className="wrap flex items-center justify-between gap-3">
        <Link to="/" className="brand" onClick={close}>
          AG<span>.</span>
        </Link>
        <nav className="navlinks hidden lg:flex">{links}</nav>
        <div className="flex items-center gap-1 sm:gap-3">
          <button
            className="icon gap-1 text-sm font-semibold"
            aria-label={lang === 'mn' ? 'English' : 'Монгол'}
            onClick={() => setLang(lang === 'mn' ? 'en' : 'mn')}
          >
            <Globe size={17} />
            {lang.toUpperCase()}
          </button>
          <button
            className="icon"
            aria-label={dark ? t('Гэрэлтэй горим', 'Light mode') : t('Харанхуй горим', 'Dark mode')}
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          <span className="mx-1 hidden h-5 border-l border-sand sm:block" />
          <Link
            className="icon"
            to={user ? '/profile' : '/login'}
            onClick={close}
            aria-label={user ? t('profile') : t('login')}
            title={user ? t('profile') : t('login')}
          >
            <UserRound />
          </Link>
          {user && (
            <button className="icon hidden lg:flex" onClick={logout} aria-label={t('logout')}>
              <LogOut />
            </button>
          )}
          <Link
            to="/cart"
            className="icon relative"
            onClick={close}
            aria-label={t('cart') + ' ' + totalCount}
          >
            <ShoppingBag />
            <span className="counter count-change" key={totalCount}>{totalCount}</span>
          </Link>
          <button
            className="icon ml-1 lg:hidden"
            aria-expanded={open}
            aria-label={t('Цэс', 'Menu')}
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
      {open && (
        <nav className="wrap navlinks flex flex-col py-6 lg:hidden">
          {links}
          {user && <Link onClick={close} to="/profile">{t('profile')}</Link>}
          <Link onClick={close} to={user ? '/orders' : '/login'}>
            {user ? t('orders') : t('login')}
          </Link>
          {user ? (
            <button className="text-left" onClick={logout}>
              {t('logout')}
            </button>
          ) : (
            <Link to="/register" onClick={close}>
              {t('register')}
            </Link>
          )}
        </nav>
      )}
    </header>
  )
}
