import { useEffect } from 'react'

// Cancel stale queries on route changes, sign-out or a StrictMode remount.
export function useRemoteLoad(load) {
  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])
}
