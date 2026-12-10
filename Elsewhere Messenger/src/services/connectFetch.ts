import { isTauri } from '@tauri-apps/api/core'
import { fetch as nativeFetch } from '@tauri-apps/plugin-http'
import { cloud } from './connectedClient'

// One network door for the social connections (Spotify, Instagram, X, Discord).
// Desktop app: Tauri's native HTTP, exactly as before.
// Browser: services that allow browser calls are fetched directly. X and Discord block browser calls,
// so those go through Elsewhere's relay (supabase/functions/elsewhere-connect-proxy), which passes the
// request on and stores nothing. The person's own token travels with each request and is never kept there.

const DIRECT = new Set(['accounts.spotify.com', 'api.spotify.com', 'graph.facebook.com', 'graph.instagram.com'])
const RELAYED = new Set(['api.x.com', 'discord.com'])
const relayUrl = () => (import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/$/, '') || '') + '/functions/v1/elsewhere-connect-proxy'

export type ConnectInit = { method?: string; headers?: Record<string, string>; body?: string | Blob | FormData; connectTimeout?: number }

/** Which route a URL takes in the browser: 'direct', 'relay' or null (not allowed). Exported for tests. */
export function browserRoute(url: string): 'direct' | 'relay' | null {
  let parsed: URL
  try { parsed = new URL(url) } catch { return null }
  if (parsed.protocol !== 'https:') return null
  if (DIRECT.has(parsed.hostname)) return 'direct'
  if (RELAYED.has(parsed.hostname)) return 'relay'
  return null
}

export async function connectFetch(url: string, init: ConnectInit = {}): Promise<Response> {
  if (isTauri()) return nativeFetch(url, init)
  const route = browserRoute(url)
  const { connectTimeout: _ignored, ...plain } = init
  void _ignored
  if (route === 'direct') return fetch(url, plain)
  if (route !== 'relay') throw new Error('This connection isn’t available in the browser.')
  if (plain.body !== undefined && typeof plain.body !== 'string') throw new Error('This upload isn’t available in the browser yet.')
  const session = (await cloud?.auth.getSession())?.data.session
  if (!session) throw new Error('Sign in to your Elsewhere account first.')
  const headers: Record<string, string> = {}
  for (const [key, value] of Object.entries(plain.headers || {})) {
    const name = key.toLowerCase()
    if (name === 'authorization' || name === 'content-type') headers[name] = value
  }
  const relayed = await fetch(relayUrl(), {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, method: (plain.method || 'GET').toUpperCase(), headers, body: plain.body ?? null }),
  })
  // The relay marks answers that came from the service itself; anything else is the relay's own refusal.
  if (relayed.headers.get('x-elsewhere-upstream') === '1') return relayed
  const problem = await relayed.json().catch(() => null) as { message?: string } | null
  throw new Error(problem?.message || 'Elsewhere’s connection relay is unavailable. Try again in a moment.')
}
