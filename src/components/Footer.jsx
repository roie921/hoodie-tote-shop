import { Link } from 'react-router-dom'
import { Mail, Phone } from 'lucide-react'
import { useAuth } from '../hooks/store'
import { useUI } from '../hooks/useUI'
import siteInfo from '../data/siteInfo'
const year = new Date().getFullYear()
export function Contact() {
  const phone = siteInfo.phone.replaceAll(' ', '')
  return (
    <div className="contact-links flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium">
      <a href={siteInfo.facebook} target="_blank" rel="noopener noreferrer">
        <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 1a11 11 0 0 0-1.7 21.87v-7.7H7.5v-3.2h2.8V9.5c0-2.78 1.65-4.32 4.17-4.32 1.2 0 2.47.22 2.47.22v2.71h-1.39c-1.37 0-1.81.85-1.81 1.74V12h3.08l-.49 3.17h-2.59v7.7A11 11 0 0 0 12 1Z" />
        </svg>
        Facebook
      </a>
      <a href={'mailto:' + siteInfo.email}><Mail size={18} />{siteInfo.email}</a>
      <a href={'tel:' + (phone.length === 8 ? '+976' : '') + phone}><Phone size={18} />{siteInfo.phone}</a>
    </div>
  )
}
export default function Footer() {
  const { t } = useUI()
  const { user, loading } = useAuth()
  return (
    <footer className="border-t border-sand mt-20">
      <div className="wrap py-10 flex flex-wrap items-center justify-between gap-6">
        <Link className="brand" to="/">
          AG<span>.</span>
        </Link>
        <div className="flex flex-wrap gap-5 text-sm">
          <Link to="/products">{t('products')}</Link>
          <Link to="/#about">{t('about')}</Link>
          {!loading && (user ? (
            <Link to="/profile">{t('profile')}</Link>
          ) : (
            <>
              <Link to="/login">{t('login')}</Link>
              <Link to="/register">{t('register')}</Link>
            </>
          ))}
        </div>
        <Contact />
        <small>© {year} AG</small>
      </div>
    </footer>
  )
}
