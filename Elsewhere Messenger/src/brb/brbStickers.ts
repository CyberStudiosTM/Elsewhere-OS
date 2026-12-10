import { loadTreasures, treasureUrl, type Treasure } from '../services/webTreasures'
import { MAX_STICKERS, type CardSticker } from './brbCard'

// Stickers on brb.exe cards: Web Treasures (shared with credit) and your own pictures (kept on this
// device in IndexedDB; they only leave it inside a card image you save or share yourself).

export type StickerSource = { kind: 'treasure'; id: string } | { kind: 'mine'; id: string }
export type BrbSticker = { key: string; source: StickerSource; x: number; y: number; w: number; aspect: number; rotation: number; flip: boolean }
/** The compact form saved with an away message (Web Treasures only: your own pictures stay on your device). */
export type SavedSticker = { t: string; x: number; y: number; w: number; a: number; r?: number; f?: 1 }

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const round = (value: number) => Math.round(value * 1000) / 1000

export function newSticker(source: StickerSource, aspect: number, count: number): BrbSticker {
  // New stickers land in the top corners of the card, away from the message.
  const spots = [[0.18, 0.12], [0.82, 0.12], [0.16, 0.88], [0.84, 0.88], [0.5, 0.06], [0.5, 0.95]]
  const [x, y] = spots[count % spots.length]
  return { key: Math.random().toString(36).slice(2, 10), source, x, y, w: 0.2, aspect: clamp(aspect || 1, 0.05, 20), rotation: 0, flip: false }
}

/** Keeps a sticker on the card with a sensible size. */
export function tidySticker(sticker: BrbSticker): BrbSticker {
  return { ...sticker, x: clamp(sticker.x, 0, 1), y: clamp(sticker.y, 0, 1), w: clamp(sticker.w, 0.04, 0.9),
    rotation: ((Math.round(sticker.rotation) % 360) + 540) % 360 - 180 }
}

export function canAddSticker(stickers: unknown[]) {
  return stickers.length < MAX_STICKERS
}

export function toCardStickers(stickers: BrbSticker[], images: Record<string, CanvasImageSource | undefined>): CardSticker[] {
  return stickers.map(s => ({ x: s.x, y: s.y, w: s.w, aspect: s.aspect, rotation: s.rotation, flip: s.flip, image: images[sourceKey(s.source)] }))
}

export function saveStickers(stickers: BrbSticker[]): SavedSticker[] {
  return stickers.filter(s => s.source.kind === 'treasure').slice(0, MAX_STICKERS).map(s => ({
    t: s.source.id, x: round(s.x), y: round(s.y), w: round(s.w), a: round(s.aspect),
    ...(s.rotation ? { r: Math.round(s.rotation) } : {}), ...(s.flip ? { f: 1 as const } : {}),
  }))
}
export function readSavedStickers(value: unknown): BrbSticker[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, MAX_STICKERS).flatMap((raw, i) => {
    const s = raw as Partial<SavedSticker>
    if (typeof s?.t !== 'string' || !/^[a-z0-9_-]{1,80}$/.test(s.t)) return []
    if (![s.x, s.y, s.w, s.a].every(n => typeof n === 'number' && Number.isFinite(n))) return []
    return [tidySticker({ key: 's' + i, source: { kind: 'treasure', id: s.t }, x: s.x!, y: s.y!, w: s.w!, aspect: clamp(s.a!, 0.05, 20),
      rotation: typeof s.r === 'number' ? s.r : 0, flip: s.f === 1 })]
  })
}

export const sourceKey = (source: StickerSource) => source.kind + ':' + source.id

/** "by Creator" for a Web Treasure (never its file name). */
export function treasureCredit(treasure: Pick<Treasure, 'creator'>) {
  const name = treasure.creator.replace(/\s*\(from download info\)\s*/gi, '').trim()
  return name ? 'by ' + name : ''
}

// ── Your own stickers (IndexedDB) ────────────────────────────────────────────────────────────────

export type MySticker = { id: string; blob: Blob; width: number; height: number; createdAt: number }
const DB = 'elsewhere-brb', STORE = 'stickers'
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1)
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'id' }) }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('Your stickers couldn’t be opened.'))
  })
}
async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = action(db.transaction(STORE, mode).objectStore(STORE))
      request.onsuccess = () => resolve(request.result as T)
      request.onerror = () => reject(request.error)
    })
  } finally { db.close() }
}
export async function saveMySticker(blob: Blob, width: number, height: number) {
  const item: MySticker = { id: crypto.randomUUID(), blob, width, height, createdAt: Date.now() }
  await run('readwrite', store => store.put(item))
  return item
}
export async function listMyStickers() {
  const items = await run<MySticker[]>('readonly', store => store.getAll())
  return items.sort((a, b) => b.createdAt - a.createdAt)
}
export const getMySticker = (id: string) => run<MySticker | undefined>('readonly', store => store.get(id))
export const deleteMySticker = (id: string) => run<void>('readwrite', store => store.delete(id))

// ── Pictures for drawing ─────────────────────────────────────────────────────────────────────────

const urlCache = new Map<string, Promise<string | null>>()
/** A URL the preview can show (animated GIFs keep moving here). */
export function stickerUrl(source: StickerSource): Promise<string | null> {
  const key = sourceKey(source)
  let hit = urlCache.get(key)
  if (!hit) {
    hit = source.kind === 'treasure'
      ? loadTreasures().then(list => { const t = list.find(item => item.id === source.id); return t ? treasureUrl(t) : null }).catch(() => null)
      : getMySticker(source.id).then(item => item ? URL.createObjectURL(item.blob) : null).catch(() => null)
    urlCache.set(key, hit)
  }
  return hit
}
const bitmapCache = new Map<string, Promise<ImageBitmap | undefined>>()
/** The picture for the saved PNG. Animated GIFs give their first frame. */
export function stickerBitmap(source: StickerSource): Promise<ImageBitmap | undefined> {
  const key = sourceKey(source)
  let hit = bitmapCache.get(key)
  if (!hit) {
    hit = stickerUrl(source).then(async url => {
      if (!url) return undefined
      const response = await fetch(url)
      return response.ok ? createImageBitmap(await response.blob()) : undefined
    }).catch(() => undefined)
    bitmapCache.set(key, hit)
  }
  return hit
}
export async function stickerImages(stickers: BrbSticker[]) {
  const out: Record<string, ImageBitmap | undefined> = {}
  await Promise.all(stickers.map(async s => { out[sourceKey(s.source)] = await stickerBitmap(s.source) }))
  return out
}
