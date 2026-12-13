import { Link } from 'react-router-dom'
import { useUI } from '../hooks/useUI'
export default function NotFound() {
  const { t } = useUI()
  return (
    <main className="wrap py-24 text-center">
      <h1 className="title mb-6">{t('Хуудас олдсонгүй', 'Page not found')}</h1>
      <Link to="/products" className="btn primary">
        {t('browse')}
      </Link>
    </main>
  )
}
