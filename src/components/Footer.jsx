import { Link } from 'react-router-dom'
import { useUI } from '../hooks/useUI'
import siteInfo from '../data/siteInfo'
const year = new Date().getFullYear()
export function Contact() {
  const { t } = useUI()
  return (
    <div className="flex flex-wrap gap-5 font-medium text-sm">
      <a href={'mailto:' + siteInfo.email}>{siteInfo.email}</a>
      <a href={'tel:' + siteInfo.phone.replaceAll(' ', '')}>{siteInfo.phone}</a>
      <span>{t('Улаанбаатар, Монгол', 'Ulaanbaatar, Mongolia')}</span>
    </div>
  )
}
export default function Footer() {
  const { t } = useUI()
  return (
    <footer className="border-t border-sand mt-20">
      <div className="wrap py-10 flex flex-wrap items-center justify-between gap-6">
        <Link className="brand" to="/">
          AG<span>.</span>
        </Link>
        <div className="flex flex-wrap gap-5 text-sm">
          <Link to="/products">{t('products')}</Link>
          <Link to="/#about">{t('about')}</Link>
          <Link to="/login">{t('login')}</Link>
          <Link to="/register">{t('register')}</Link>
        </div>
        <Contact />
        <small>© {year} AG</small>
      </div>
    </footer>
  )
}
