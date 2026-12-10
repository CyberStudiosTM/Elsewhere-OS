import { isTauri } from '@tauri-apps/api/core'

// Sign-in for the social connections on Elsewhere Web. The service's sign-in page opens in a popup and
// returns to /oauth-callback.html on this same site, which posts the result back here.

export type OAuthResult = { state: string; code: string; error: string }

/** The address to register as the redirect URI in a Spotify, X or Discord developer app (browser only). */
export function webOAuthCallback() {
  return new URL((import.meta.env.BASE_URL || '/') + 'oauth-callback.html', location.origin).href
}

/** Desktop: the loopback address the app listens on. Browser: the web return page. */
export function oauthRedirect(desktopCallback: string) {
  return isTauri() ? desktopCallback : webOAuthCallback()
}

/** Accepts only a message from this site's own return page, for the sign-in we started. Exported for tests. */
export function matchOAuthMessage(event: { origin: string; data: unknown }, origin: string, state: string): OAuthResult | null {
  if (event.origin !== origin) return null
  const data = event.data as Partial<OAuthResult> & { type?: string } | null
  if (!data || data.type !== 'elsewhere-oauth' || data.state !== state) return null
  return { state: data.state, code: typeof data.code === 'string' ? data.code : '', error: typeof data.error === 'string' ? data.error : '' }
}

/**
 * Opens the sign-in page in a popup and waits (up to 5 minutes) for the result.
 * Must be called straight from a click, or the browser blocks the popup.
 */
export function signInWithPopup(url: string, state: string): Promise<OAuthResult> {
  try { sessionStorage.setItem('elsewhere.oauth.return', location.pathname + location.search) } catch { /* optional */ }
  const popup = window.open(url, 'elsewhere-oauth', 'popup,width=520,height=720')
  if (!popup) return Promise.reject(new Error('Your browser blocked the sign-in window. Allow pop-ups for Elsewhere and try again.'))
  return new Promise((resolve, reject) => {
    const done = (finish: () => void) => { window.removeEventListener('message', onMessage); window.clearInterval(watch); window.clearTimeout(timer); finish() }
    const onMessage = (event: MessageEvent) => {
      const result = matchOAuthMessage(event, location.origin, state)
      if (result) done(() => resolve(result))
    }
    window.addEventListener('message', onMessage)
    const timer = window.setTimeout(() => done(() => reject(new Error('Sign-in took too long. Try connecting again.'))), 5 * 60_000)
    const watch = window.setInterval(() => {
      if (popup.closed) window.setTimeout(() => done(() => reject(new Error('The sign-in window was closed before finishing.'))), 400)
    }, 600)
  })
}
