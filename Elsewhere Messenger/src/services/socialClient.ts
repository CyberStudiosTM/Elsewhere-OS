import { useEffect, useState } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import type { SupabaseClient } from '@supabase/supabase-js'
import { borrowingClient, cloud } from './connectedClient'
import { borrowedAccessToken } from './sessionBridge'

// The Elsewhere social pages (Home, Forums, Journal, Notifications, Profiles) run in a browser tab on the web and in
// the "elsewhere-social" window in the desktop app. That window has no sign-in of its own: like the Profile window,
// it borrows a short-lived token from the main window (see sessionBridge.ts).
const borrows = () => isTauri() && getCurrentWindow().label === 'elsewhere-social'
let borrowed: SupabaseClient | null = null

/** The signed-in client for social pages. */
export function socialClient(): SupabaseClient | null {
  if (borrows()) return (borrowed ??= borrowingClient(borrowedAccessToken)) || cloud
  return cloud
}

function userIdFrom(token: string | null) {
  if (!token) return null
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const sub = JSON.parse(atob(part + '='.repeat((4 - part.length % 4) % 4))).sub
    return typeof sub === 'string' && /^[0-9a-f-]{36}$/i.test(sub) ? sub : null
  } catch { return null }
}

/** The signed-in account id: undefined while checking, null when signed out. */
export function useSocialAccount(): string | null | undefined {
  const [account, setAccount] = useState<string | null | undefined>(() => cloud ? undefined : null)
  useEffect(() => {
    if (!cloud) return
    if (borrows()) {
      let alive = true
      const check = () => void borrowedAccessToken().then(token => { if (alive) setAccount(userIdFrom(token)) })
      check()
      // The main window may sign in or out while this window is open.
      const timer = window.setInterval(check, 60_000)
      window.addEventListener('focus', check)
      return () => { alive = false; window.clearInterval(timer); window.removeEventListener('focus', check) }
    }
    const { data } = cloud.auth.onAuthStateChange((_event, session) => setAccount(session?.user.id ?? null))
    return () => data.subscription.unsubscribe()
  }, [])
  return account
}
