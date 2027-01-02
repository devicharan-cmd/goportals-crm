'use client'

import { useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'

type LogoutStatus = { active: boolean; serverNow: string; nextLogoutAt: string }

const isInformationPage = () => ['/about', '/privacy'].includes(window.location.pathname.replace(/\/$/, ''))
const isPublicAuthPage = () => isInformationPage() || /^\/(login|signup|forgot-password|auth)(\/|$)/.test(window.location.pathname)

export function DailyLogoutWatcher() {
  useEffect(() => {
    if (isInformationPage()) return
    const supabase = createClient()
    let stopped = false
    let timer: number | undefined
    let checking = false

    async function checkSession() {
      if (stopped || checking || isInformationPage()) return
      checking = true
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (stopped) return
        if (!session) {
          // Revocation can clear local auth before the watcher receives a status.
          if (!isPublicAuthPage()) window.location.replace('/login?reason=daily-logout')
          return
        }
        const { data, error } = await supabase.rpc('crm_daily_logout_status')
        if (error || !data || stopped) return
        const status = data as LogoutStatus
        if (!status.active) {
          // A login in another tab may have replaced the session while we waited.
          const current = await supabase.auth.getSession()
          if (current.data.session?.access_token !== session.access_token) return
          await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
          if (!stopped) window.location.replace('/login?reason=daily-logout')
          return
        }
        window.clearTimeout(timer)
        const remaining = Date.parse(status.nextLogoutAt) - Date.parse(status.serverNow)
        if (Number.isFinite(remaining) && remaining > 0) {
          timer = window.setTimeout(() => {
            if (!navigator.onLine) {
              // The server will reject the old session on reconnect.
              if (!stopped) window.location.replace('/login?reason=daily-logout')
              return
            }
            void checkSession().catch(() => undefined)
          }, remaining + 100)
        }
      } finally {
        checking = false
      }
    }

    const check = () => { void checkSession().catch(() => undefined) }
    const { data: { subscription } } = supabase.auth.onAuthStateChange(event => {
      // Run outside the Auth callback's session lock.
      if (event === 'SIGNED_OUT' && !isPublicAuthPage()) {
        window.setTimeout(() => { if (!stopped) window.location.replace('/login') }, 0)
        return
      }
      window.setTimeout(check, 0)
    })
    const interval = window.setInterval(check, 60_000)
    window.addEventListener('focus', check)
    window.addEventListener('online', check)
    document.addEventListener('visibilitychange', check)
    check()
    return () => {
      stopped = true
      window.clearTimeout(timer)
      window.clearInterval(interval)
      subscription.unsubscribe()
      window.removeEventListener('focus', check)
      window.removeEventListener('online', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return null
}
