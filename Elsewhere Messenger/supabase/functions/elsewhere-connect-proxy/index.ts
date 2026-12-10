// Connection relay for Elsewhere Web.
//
// X and Discord don't allow calls from a web page, so Elsewhere Web sends those calls here and this
// function passes them on. It's deliberately narrow:
//   - only signed-in, verified Elsewhere accounts can use it
//   - only the exact X and Discord endpoints Elsewhere uses are allowed (no open proxy)
//   - only the Authorization and Content-Type headers are passed on
//   - nothing is stored, and tokens, bodies and URLs are never logged
// The person's own token comes with each request; Elsewhere never keeps it.
import { createClient } from 'npm:@supabase/supabase-js@2.119.0'
import { allowed } from './allow.ts'

const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
function projectKey(keysVariable: string, legacyVariable: string): string {
  const keys = Deno.env.get(keysVariable)
  if (keys) {
    try {
      const key = JSON.parse(keys)?.default
      if (typeof key === 'string' && key.trim()) return key
    } catch { /* fall back to the legacy key */ }
  }
  return Deno.env.get(legacyVariable) || ''
}
const publicKey = projectKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY')

const ORIGINS = new Set(['https://elsewhereos.online', 'http://localhost:5173', 'http://127.0.0.1:5173'])
function cors(origin: string | null) {
  const headers: Record<string, string> = { 'Cache-Control': 'no-store', Vary: 'Origin' }
  if (origin && ORIGINS.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin
    headers['Access-Control-Allow-Headers'] = 'authorization, content-type, apikey, x-client-info'
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS'
    headers['Access-Control-Expose-Headers'] = 'x-elsewhere-upstream, retry-after'
  }
  return headers
}
const refuse = (status: number, message: string, origin: string | null) =>
  new Response(JSON.stringify({ message }), { status, headers: { ...cors(origin), 'Content-Type': 'application/json' } })

// A light per-instance limit so one account can't hammer X or Discord through Elsewhere.
const recent = new Map<string, number[]>()
function overLimit(user: string) {
  const now = Date.now()
  const hits = (recent.get(user) || []).filter(time => now - time < 60_000)
  hits.push(now)
  recent.set(user, hits)
  if (recent.size > 5000) recent.clear()
  return hits.length > 120
}

Deno.serve(async request => {
  const origin = request.headers.get('Origin')
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) })
  if (request.method !== 'POST') return refuse(405, 'Unsupported request.', origin)
  if (origin && !ORIGINS.has(origin)) return refuse(403, 'This relay is only for Elsewhere.', origin)
  if (!supabaseUrl || !publicKey) return refuse(503, 'The connection relay isn’t set up yet.', origin)

  const jwt = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
  if (!jwt) return refuse(401, 'Sign in to Elsewhere first.', origin)
  const auth = createClient(supabaseUrl, publicKey, { auth: { autoRefreshToken: false, persistSession: false } })
  const { data: who, error: whoError } = await auth.auth.getUser(jwt)
  if (whoError || !who.user?.email_confirmed_at) return refuse(401, 'Sign in to Elsewhere first.', origin)
  if (overLimit(who.user.id)) return refuse(429, 'Slow down a little, then try again.', origin)

  try {
    const text = await request.text()
    if (text.length > 64_000) return refuse(413, 'That message is too large.', origin)
    const input = JSON.parse(text) as { url?: unknown; method?: unknown; headers?: Record<string, unknown>; body?: unknown }
    const method = String(input.method || 'GET').toUpperCase()
    let target: URL
    try { target = new URL(String(input.url || '')) } catch { return refuse(400, 'Invalid connection request.', origin) }
    if (!allowed(method, target)) return refuse(403, 'That connection request isn’t allowed.', origin)

    const headers: Record<string, string> = { 'User-Agent': 'ElsewhereMessenger (Web, 1.0)', Accept: 'application/json' }
    for (const name of ['authorization', 'content-type']) {
      const value = input.headers?.[name]
      if (typeof value === 'string' && value.length <= 4096 && !/[\r\n]/.test(value)) headers[name] = value
    }
    const body = method === 'POST' && typeof input.body === 'string' ? input.body : undefined
    const upstream = await fetch(target, { method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(15_000) })
    const reply = await upstream.arrayBuffer()
    const out: Record<string, string> = { ...cors(origin), 'x-elsewhere-upstream': '1', 'Content-Type': upstream.headers.get('content-type') || 'application/json' }
    const retry = upstream.headers.get('retry-after')
    if (retry) out['retry-after'] = retry
    return new Response(reply, { status: upstream.status, headers: out })
  } catch {
    // Tokens and bodies are intentionally kept out of logs.
    return refuse(502, 'X or Discord didn’t answer. Try again in a moment.', origin)
  }
})
