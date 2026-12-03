import { isTauri } from '@tauri-apps/api/core'

/** Elsewhere Web: the Messenger running in a normal browser (phones included), built with VITE_WEB_APP=1.
 *  `?web` turns it on in the dev server for testing. */
export function isWebApp() {
  if (isTauri()) return false
  if (import.meta.env.VITE_WEB_APP === '1') return true
  try { return import.meta.env.DEV && new URLSearchParams(window.location.search).has('web') } catch { return false }
}

const REMEMBER = 'elsewhere.web.remember'

/** "Remember me" on the web keeps the sign-in in localStorage; otherwise it lasts until the tab closes. */
export function setWebRemember(remember: boolean) {
  try { localStorage.setItem(REMEMBER, remember ? '1' : '0') } catch { /* private mode */ }
}
function remembers() {
  try { return localStorage.getItem(REMEMBER) !== '0' } catch { return false }
}

export const webAuthStorage = {
  getItem(key: string) {
    try { return localStorage.getItem(key) ?? sessionStorage.getItem(key) } catch { return null }
  },
  setItem(key: string, value: string) {
    try {
      if (remembers()) { localStorage.setItem(key, value); sessionStorage.removeItem(key) }
      else { sessionStorage.setItem(key, value); localStorage.removeItem(key) }
    } catch { /* storage blocked: the sign-in lasts for this page only */ }
  },
  removeItem(key: string) {
    try { localStorage.removeItem(key); sessionStorage.removeItem(key) } catch { /* none */ }
  },
}
