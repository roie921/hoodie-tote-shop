import { useAuth } from '../hooks/store'
import { useUI } from '../hooks/useUI'
import { useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'

const inputClass = 'field mt-1'
export default function Auth({ mode = 'login' }) {
  const { t } = useUI()
  const isRegister = mode === 'register'
  const location = useLocation()
  const { user } = useAuth()
  const [form, setForm] = useState({ fullName: '', phone: '', email: '', password: '', confirm: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  if (user) return <Navigate to={location.state?.from || '/'} replace />
  const update = (e) => setForm((current) => ({ ...current, [e.target.name]: e.target.value }))
  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setMessage('')
    if (isRegister && !form.fullName.trim()) return setError(t('Нэрээ оруулна уу.', 'Enter your name.'))
    if (isRegister && form.password !== form.confirm)
      return setError(t('Нууц үгүүд хоорондоо таарахгүй байна.', 'Passwords do not match.'))
    if (form.password.length < 6)
      return setError(t('Нууц үг хамгийн багадаа 6 тэмдэгт байна.', 'Use at least six characters.'))
    setBusy(true)
    try {
      if (isRegister) {
        const { data, error: issue } = await supabase.auth.signUp({
          email: form.email.trim(),
          password: form.password,
          options: { data: { full_name: form.fullName.trim(), phone: form.phone.trim() } },
        })
        if (issue) throw issue
        if (!data.session)
          setMessage(
            t(
              'Бүртгэл үүслээ. Имэйл баталгаажуулалт идэвхтэй байгаа бол имэйлээ шалгана уу.',
              'Check your email to confirm your account.',
            ),
          )
      } else {
        const { error: issue } = await supabase.auth.signInWithPassword({
          email: form.email.trim(),
          password: form.password,
        })
        if (issue) throw issue
      }
    } catch (issue) {
      setError(
        issue.code === 'invalid_credentials'
          ? t('И-мэйл эсвэл нууц үг буруу байна.', 'Invalid email or password.')
          : t('Мэдээллээ шалгаад дахин оролдоно уу.', 'Check your details and try again.'),
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="mx-auto max-w-md px-6 py-16">
      <h1 className="text-center text-3xl font-semibold">{t(isRegister ? 'register' : 'login')}</h1>
      <p className="mt-3 text-center text-stone">AG · {t('Захиалгат хэвлэл', 'Custom printing')}</p>
      <form className="mt-8 space-y-4" onSubmit={submit}>
        {isRegister && (
          <>
            <label className="block text-sm">
              {t('name')}
              <input
                required
                maxLength="100"
                name="fullName"
                value={form.fullName}
                onChange={update}
                className={inputClass}
              />
            </label>
            <label className="block text-sm">
              {t('phone')}
              <input
                name="phone"
                type="tel"
                maxLength="20"
                value={form.phone}
                onChange={update}
                className={inputClass}
              />
            </label>
          </>
        )}
        <label className="block text-sm">
          {t('И-мэйл', 'Email')}
          <input
            required
            name="email"
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={update}
            className={inputClass}
          />
        </label>
        <label className="block text-sm">
          {t('Нууц үг', 'Password')}
          <input
            required
            name="password"
            type="password"
            minLength="6"
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            value={form.password}
            onChange={update}
            className={inputClass}
          />
        </label>
        {isRegister && (
          <label className="block text-sm">
            {t('Нууц үг давтах', 'Confirm password')}
            <input
              required
              name="confirm"
              type="password"
              minLength="6"
              value={form.confirm}
              onChange={update}
              className={inputClass}
            />
          </label>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">
            {message}
          </p>
        )}
        <button disabled={busy} className="w-full btn primary">
          {busy ? t('loading') : t(isRegister ? 'register' : 'login')}
        </button>
      </form>
      <div className="mt-6 flex flex-col items-center gap-4 text-sm">
        <Link state={location.state} to={isRegister ? '/login' : '/register'} className="underline">
          {isRegister
            ? t('Бүртгэлтэй юу? Нэвтрэх', 'Already registered? Sign in')
            : t('Бүртгэлгүй юу? Бүртгүүлэх', 'New here? Register')}
        </Link>
        <Link to="/" className="text-stone underline">
          {t('Зочноор үргэлжлүүлэх', 'Continue as guest')}
        </Link>
      </div>
    </main>
  )
}
