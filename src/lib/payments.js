import { supabase } from './supabaseClient'

export async function paymentRequest(action, orderId, signal) {
  const { data: { session } } = await supabase.auth.getSession()
  signal?.throwIfAborted()
  if (!session?.access_token) throw new Error('Sign in required')
  return fetch('/api/payments/' + action, {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
    body: JSON.stringify({ orderId }),
  })
}
