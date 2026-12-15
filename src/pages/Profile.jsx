import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Palette, Package, UserRound } from 'lucide-react'
import { useAuth } from '../hooks/store'
import { useUI } from '../hooks/useUI'
import { supabase } from '../lib/supabaseClient'
import AccountNav from '../components/AccountNav'

export default function Profile() {
  const { t } = useUI()
  const { user, profile, refreshProfile, isAdmin } = useAuth()
  const [status, setStatus] = useState('')
  async function save(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const full_name = data.get('name').trim()
    const phone = data.get('phone').replaceAll(' ', '')
    if (!full_name || (phone && !/^\+?[0-9]{8,15}$/.test(phone))) return setStatus('invalid')
    setStatus('loading')
    try {
      const { error } = await supabase.from('profiles').update({ full_name, phone: phone || null })
        .eq('id', user.id).select('id').single()
      if (error) throw error
      await refreshProfile()
      setStatus('saved')
    } catch {
      setStatus('error')
    }
  }
  return (
    <main className="account-page">
      <AccountNav />
      <div className="flex items-center gap-4">
        <span className="account-avatar"><UserRound size={28} /></span>
        <div className="min-w-0">
          <h1 className="title break-words">{profile?.full_name || t('profile')}</h1>
          <p className="text-stone text-sm break-all mt-1">{user.email}</p>
        </div>
      </div>
      <div className="grid md:grid-cols-[1.4fr_1fr] gap-5 items-start">
        <form key={user.id} className="panel space-y-5" onSubmit={save} onChange={() => { if (status !== 'loading') setStatus('') }}>
          <h2 className="text-xl font-semibold">{t('Хувийн мэдээлэл', 'Personal information')}</h2>
          {profile ? <>
            <label className="block">{t('name')}
              <input className="field mt-2" name="name" autoComplete="name" defaultValue={profile.full_name || ''} required maxLength={100} />
            </label>
            <label className="block">{t('phone')}
              <input className="field mt-2" name="phone" autoComplete="tel" type="tel" maxLength={20} defaultValue={profile.phone || ''} />
            </label>
            <div className="flex items-center flex-wrap gap-3">
              <button disabled={status === 'loading'} className="btn primary">{status === 'loading' ? t('loading') : t('save')}</button>
              <span role="status" className="text-sm">{status === 'saved' ? t('Хадгалагдлаа', 'Saved') :
                status === 'invalid' ? t('Нэр, утасны дугаараа шалгана уу.', 'Check your name and phone number.') :
                status === 'error' ? t('error') : ''}</span>
            </div>
          </> : <button type="button" className="more" onClick={() => refreshProfile().catch(() => setStatus('error'))}>
            {status === 'error' && t('error') + ' '}{t('retry')}
          </button>}
        </form>
        <aside className="grid gap-4">
          <Link className="panel shortcut" to="/orders">
            <Package /><strong>{t('myOrders')}</strong><ArrowUpRight />
            <span>{t('Захиалгын явц, төлбөр, түүх', 'Track orders, payments and history')}</span>
          </Link>
          <Link className="panel shortcut" to="/profile/designs">
            <Palette /><strong>{t('designs')}</strong><ArrowUpRight />
            <span>{t('Загвараа харах, үргэлжлүүлэн засах', 'View and edit your designs')}</span>
          </Link>
          {isAdmin && <Link className="btn secondary" to="/admin/orders">{t('admin')} →</Link>}
        </aside>
      </div>
    </main>
  )
}
