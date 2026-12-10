import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { isTauri } from '@tauri-apps/api/core'
import { emitTo, listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { borrowingClient, cloud } from '../services/connectedClient'
import { borrowedAccessToken } from '../services/sessionBridge'
import { asEffect, type BrbEffect } from './brbEffects'
import { brbSkin } from './brbSkins'
import { readSavedStickers, saveStickers, type SavedSticker } from './brbStickers'

// brb.exe's account features (supabase/17_brb.sql). Everything here is optional: signed out, or before
// the SQL is run, brb.exe still makes and saves cards.

export const BRB_LABEL = 'brb'
/** Public share page (Elsewhere Web). */
export const BRB_WEB_BASE = 'https://elsewhereos.online/brb/'
export const BRB_CHANGED = 'elsewhere:brb:changed'

export type AwayStyle = { skin: string; effect: BrbEffect; icon: string; nowPlaying?: string; stickers?: SavedSticker[] }
export type AwayMessage = { user_id: string; body: string; style: AwayStyle; auto_reply: boolean; is_active: boolean; away_since: string; updated_at: string }
export type ArchivedAway = { id: string; body: string; style: AwayStyle; created_at: string }
export type SharedAway = { handle: string; body: string; style: AwayStyle }
export type BrbStat = 'cards_made' | 'signup_started' | 'signup_finished'

export function isBrbWindow() {
  if (isTauri()) return getCurrentWindow().label === BRB_LABEL
  return new URLSearchParams(window.location.search).has('brb')
}

export function normalizeStyle(value: unknown): AwayStyle {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const icon = typeof raw.icon === 'string' && raw.icon.length <= 8 ? raw.icon : '🌙'
  const nowPlaying = typeof raw.nowPlaying === 'string' ? raw.nowPlaying.slice(0, 120) : undefined
  const stickers = saveStickers(readSavedStickers(raw.stickers))
  return { skin: brbSkin(typeof raw.skin === 'string' ? raw.skin : undefined).id, effect: asEffect(raw.effect), icon,
    ...(nowPlaying ? { nowPlaying } : {}), ...(stickers.length ? { stickers } : {}) }
}

let borrowed: SupabaseClient | null = null
/** The brb window borrows the main window's sign-in; everywhere else uses the shared client. */
function client() {
  if (!cloud) return null
  if (isTauri() && getCurrentWindow().label === BRB_LABEL) return (borrowed ??= borrowingClient(borrowedAccessToken)) || cloud
  return cloud
}

function tokenUser(token: string | null) {
  if (!token) return null
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const sub = JSON.parse(atob(part + '='.repeat((4 - part.length % 4) % 4))).sub
    return typeof sub === 'string' && /^[0-9a-f-]{36}$/i.test(sub) ? sub : null
  } catch { return null }
}

/** Who is signed in (id + @handle), or null. Never throws. */
export async function brbAccount(): Promise<{ id: string; handle: string } | null> {
  try {
    const db = client()
    if (!db || !cloud) return null
    const token = isTauri() && getCurrentWindow().label === BRB_LABEL
      ? await borrowedAccessToken()
      : (await cloud.auth.getSession()).data.session?.access_token ?? null
    const id = tokenUser(token)
    if (!id) return null
    const { data } = await db.from('elsewhere_profiles').select('handle').eq('id', id).maybeSingle()
    return data?.handle ? { id, handle: data.handle as string } : null
  } catch { return null }
}

function need() {
  const db = client()
  if (!db) throw new Error('Elsewhere Accounts aren’t set up in this build.')
  return db
}
function friendly(error: { message: string }) {
  return /does not exist|Could not find the (function|table)|schema cache/i.test(error.message)
    ? new Error('Away messages aren’t switched on yet (supabase/17_brb.sql hasn’t been run).')
    : new Error(error.message)
}

export async function setAwayMessage(body: string, style: AwayStyle, autoReply: boolean) {
  const { data, error } = await need().rpc('set_elsewhere_away', { body, style, auto_reply: autoReply })
  if (error) throw friendly(error)
  announceBrbChange({ presence: 'Away' })
  return data as AwayMessage
}
export async function clearAwayMessage() {
  const { error } = await need().rpc('clear_elsewhere_away')
  if (error) throw friendly(error)
  announceBrbChange()
}
export async function archiveCard(body: string, style: AwayStyle) {
  const { error } = await need().rpc('archive_elsewhere_away', { body, style })
  if (error) throw friendly(error)
}
export async function listArchive(): Promise<ArchivedAway[]> {
  const { data, error } = await need().from('elsewhere_away_archive').select('id,body,style,created_at').order('created_at', { ascending: false }).limit(60)
  if (error) throw friendly(error)
  return (data || []).map(row => ({ ...row, style: normalizeStyle(row.style) }) as ArchivedAway)
}
export async function deleteArchived(id: string) {
  const { error } = await need().from('elsewhere_away_archive').delete().eq('id', id)
  if (error) throw friendly(error)
}
export async function getMyAway(userId: string): Promise<AwayMessage | null> {
  const { data, error } = await need().from('elsewhere_away_messages').select('*').eq('user_id', userId).maybeSingle()
  if (error) throw friendly(error)
  return data ? { ...data, style: normalizeStyle(data.style) } as AwayMessage : null
}
/** Friends' active away messages (RLS only returns active rows of accepted friends). */
export async function getFriendAways(ids: string[]): Promise<Record<string, AwayMessage>> {
  if (!ids.length) return {}
  const out: Record<string, AwayMessage> = {}
  for (let offset = 0; offset < ids.length; offset += 100) {
    const { data, error } = await need().from('elsewhere_away_messages').select('*').in('user_id', ids.slice(offset, offset + 100)).eq('is_active', true)
    if (error) throw friendly(error)
    for (const row of data || []) out[row.user_id as string] = { ...row, style: normalizeStyle(row.style) } as AwayMessage
  }
  return out
}
/** The public share card: handle + body + style, only while that away message is on. */
export async function getSharedAway(handle: string): Promise<SharedAway | null> {
  const db = client()
  if (!db) return null
  const clean = handle.trim().replace(/^@/, '').toLowerCase()
  if (!/^[a-z0-9_.]{3,30}$/.test(clean)) return null
  const { data, error } = await db.rpc('get_elsewhere_away_card', { target_handle: clean })
  if (error || !data) return null
  const row = data as { handle?: unknown; body?: unknown; style?: unknown }
  return typeof row.handle === 'string' && typeof row.body === 'string' ? { handle: row.handle, body: row.body, style: normalizeStyle(row.style) } : null
}
/** Anonymous daily counter. Fire-and-forget; never blocks or fails the caller. */
export function bumpBrbStat(stat: BrbStat) {
  try { void client()?.rpc('bump_elsewhere_brb_stat', { stat }).then(() => {}, () => {}) } catch { /* optional */ }
}

export function brbShareUrl(handle: string) {
  const base = !isTauri() && typeof window !== 'undefined' && /^https?:/.test(window.location.protocol) && import.meta.env.VITE_WEB_APP === '1'
    ? new URL(`${import.meta.env.BASE_URL}brb/`, window.location.origin).href
    : BRB_WEB_BASE
  return `${base}?u=${encodeURIComponent(handle)}`
}

const SIGNUP_FLAG = 'elsewhere.brb.signup-started'
export function noteSignupStarted() {
  bumpBrbStat('signup_started')
  try { localStorage.setItem(SIGNUP_FLAG, '1') } catch { /* optional */ }
}
/** Main window: count a finished sign-up once, when someone who started it from brb.exe signs in. */
export function noteSignupFinished() {
  try {
    if (localStorage.getItem(SIGNUP_FLAG) !== '1') return
    localStorage.removeItem(SIGNUP_FLAG)
  } catch { return }
  bumpBrbStat('signup_finished')
}

/** Tell every window an away message changed. */
export function announceBrbChange(detail: { presence?: 'Away' } = {}) {
  window.dispatchEvent(new CustomEvent(BRB_CHANGED, { detail }))
  if (isTauri() && getCurrentWindow().label !== 'main') void emitTo('main', BRB_CHANGED, detail).catch(() => {})
}
export function watchBrbChanges(action: (detail: { presence?: 'Away' }) => void) {
  const local = (event: Event) => action((event as CustomEvent<{ presence?: 'Away' }>).detail || {})
  window.addEventListener(BRB_CHANGED, local)
  let stop: (() => void) | undefined
  let disposed = false
  if (isTauri()) void listen<{ presence?: 'Away' }>(BRB_CHANGED, ({ payload }) => action(payload || {}))
    .then(unlisten => { if (disposed) unlisten(); else stop = unlisten }).catch(() => {})
  return () => { disposed = true; stop?.(); window.removeEventListener(BRB_CHANGED, local) }
}

const awayCache: { key: string; value: Record<string, AwayMessage> } = { key: '', value: {} }
/** Buddy lists: friends' active away messages, refreshed every minute and whenever one changes. */
export function useFriendAways(ids: string[]) {
  const key = [...ids].sort().join(',')
  const [state, setState] = useState<{ key: string; value: Record<string, AwayMessage> }>(awayCache)
  useEffect(() => {
    if (!key || !cloud) return
    let alive = true
    const load = () => void getFriendAways(key.split(',')).then(value => {
      awayCache.key = key; awayCache.value = value
      if (alive) setState({ key, value })
    }).catch(() => {})
    load()
    const timer = window.setInterval(load, 60000)
    const stop = watchBrbChanges(load)
    return () => { alive = false; window.clearInterval(timer); stop() }
  }, [key])
  return state.key === key ? state.value : {}
}

/** The signed-in person's own away message (main window), kept fresh when brb.exe changes it. */
export function useMyAway(userId: string) {
  const [state, setState] = useState<{ userId: string; away: AwayMessage | null }>({ userId: '', away: null })
  useEffect(() => {
    if (!userId || !cloud) return
    let alive = true
    const load = () => void getMyAway(userId).then(away => { if (alive) setState({ userId, away }) }).catch(() => {})
    load()
    const stop = watchBrbChanges(load)
    return () => { alive = false; stop() }
  }, [userId])
  return state.userId === userId ? state.away : null
}
