import { AuthContext } from '../hooks/store'
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    const request = { current: 0 }
    const loadProfile = async (currentSession) => {
      if (!active) return
      const ticket = ++request.current
      setSession(currentSession)
      setProfile((old) => (old?.id === currentSession?.user?.id ? old : null))
      if (!currentSession?.user) {
        setProfile(null)
        setLoading(false)
        return
      }
      const { data, error } = await supabase
        .from('profiles')
        .select('id,full_name,phone,role')
        .eq('id', currentSession.user.id)
        .maybeSingle()
      if (!active || ticket !== request.current) return
      if (error) console.error('Profile loading failed:', error.message)
      setProfile(data ?? null)
      setLoading(false)
    }
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setTimeout(() => {
        if (active) loadProfile(newSession)
      }, 0)
    })
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const refreshProfile = async () => {
    if (!session?.user) return
    const { data, error } = await supabase
      .from('profiles')
      .select('id,full_name,phone,role')
      .eq('id', session.user.id)
      .maybeSingle()
    if (error) throw error
    setProfile((current) => current && current.id !== session.user.id ? current : data)
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        loading,
        isAdmin: profile?.id === session?.user?.id && profile?.role === 'admin',
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
