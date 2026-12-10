import { afterEach, describe, expect, it, vi } from 'vitest'
import { BRB_SKINS, BRB_SKIN_GROUPS, brbSkinFromStation, gradientStops } from '../brb/brbSkins'
import { CARD_SIZES, MAX_STICKERS, cardMessageBox, renderCard, stickerFromRect, stickerRect, stickersCoverMessage, type CardFormat } from '../brb/brbCard'
import { canAddSticker, newSticker, readSavedStickers, saveStickers, tidySticker, treasureCredit, type BrbSticker } from '../brb/brbStickers'
import { SKIN_FAMILIES, STARTER_SKINS } from '../skinmapper/stationerySkins'
import { contrastRatio, parseColor } from '../skinmapper/contrast'
import { removeBackground } from '../studio/backgroundRemover'

function fakeCanvas() {
  const drawn: unknown[] = []
  const gradient = { addColorStop() {} }
  const target: Record<string | symbol, unknown> = {}
  const ctx = new Proxy(target, {
    get(_, key) {
      if (key in target) return target[key]
      if (key === 'measureText') return (text: string) => ({ width: Array.from(text).length * 20 })
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => gradient
      return (...args: unknown[]) => { if (key === 'drawImage') drawn.push(args[0]) }
    },
    set(_, key, value) { target[key] = value; return true },
  })
  const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement
  return { canvas, drawn }
}
const ratio = (a: string, b: string) => contrastRatio(parseColor(a)!, parseColor(b)!)

describe('brb skins for every Elsewhere skin', () => {
  const generated = BRB_SKINS.slice(5)
  it('makes one account skin per Messenger skin, after the five originals', () => {
    const originals = new Set(BRB_SKINS.slice(0, 5).map(skin => skin.id))
    const expected = Object.keys(STARTER_SKINS).filter(key => !originals.has(key))
    expect(generated.map(skin => skin.id).sort()).toEqual(expected.sort())
    expect(generated.every(skin => !skin.free)).toBe(true)
    expect(new Set(BRB_SKINS.map(skin => skin.id)).size).toBe(BRB_SKINS.length)
  })
  it('groups the picker like the Messenger Skins menu', () => {
    expect(BRB_SKIN_GROUPS[0].skins.map(skin => skin.id)).toEqual(['classic', 'bubblegum-bloodbath', 'candy-pack', 'dead-signal', 'deadly-good'])
    const families = SKIN_FAMILIES.map(f => f.family).filter(f => generated.some(skin => skin.family === f))
    expect(BRB_SKIN_GROUPS.slice(1).map(group => group.id)).toEqual(families)
    expect(BRB_SKIN_GROUPS.flatMap(group => group.skins).length).toBe(BRB_SKINS.length)
  })
  it('uses flat palettes (no device art) and the skin’s own pattern when it has one', () => {
    for (const skin of generated) {
      expect(skin.backdrop === 'pattern' || skin.backdrop === 'wash').toBe(true)
      if (STARTER_SKINS[skin.id].patterns.length) expect(skin.pattern?.kind).toBe(STARTER_SKINS[skin.id].patterns[0].kind)
    }
  })
  it('keeps text readable: 4.5:1 for the message, meta, badge and footer', () => {
    for (const skin of generated) {
      const body = skin.body as string
      expect(ratio(skin.message.fill as string, body), skin.id + ' message').toBeGreaterThanOrEqual(4.5)
      expect(ratio(skin.meta, body), skin.id + ' meta').toBeGreaterThanOrEqual(4.5)
      expect(ratio(skin.badge.text, skin.badge.fill), skin.id + ' badge').toBeGreaterThanOrEqual(4.5)
      const behind = skin.pattern ? skin.pattern.base : skin.wash!.bottom
      expect(ratio(skin.foot.color, behind), skin.id + ' footer').toBeGreaterThanOrEqual(4.5)
    }
  })
  it('never falls back to Comic Sans or a bare cursive', () => {
    for (const skin of generated) for (const font of [skin.message.font, skin.foot.font]) {
      expect(font).not.toMatch(/comic/i)
      expect(font).not.toMatch(/(^|,)\s*cursive\s*$/i)
    }
    expect(brbSkinFromStation('x', { ...STARTER_SKINS['luna-blue'], theme: { ...STARTER_SKINS['luna-blue'].theme, tokens: { fontFamily: 'Comic Sans MS' } } }).message.font).not.toMatch(/comic/i)
  })
  it('reads CSS gradients into paint stops', () => {
    expect(gradientStops('linear-gradient(to bottom, #fff 0%, #000 100%)', '#123')).toEqual([[0, '#fff'], [1, '#000']])
    expect(gradientStops('#abc', '#123')).toEqual([[0, '#abc'], [1, '#abc']])
    expect(gradientStops(undefined, '#123')).toEqual([[0, '#123'], [1, '#123']])
  })
  for (const format of ['story', 'square'] as CardFormat[]) it(`renders every skin as a ${format} without throwing`, async () => {
    for (const skin of BRB_SKINS) {
      const { canvas } = fakeCanvas()
      await renderCard(canvas, { body: 'gone 2 the mall', skin: skin.id, effect: 'glitter', icon: '🌙', handle: 'me', since: '3:33 AM', autoReply: true }, format, {})
      expect([canvas.width, canvas.height]).toEqual([CARD_SIZES[format].width, CARD_SIZES[format].height])
    }
  })
})

describe('brb stickers', () => {
  const sticker = (patch: Partial<BrbSticker> = {}): BrbSticker => ({ key: 'k', source: { kind: 'treasure', id: 'star' }, x: 0.5, y: 0.5, w: 0.2, aspect: 1, rotation: 0, flip: false, ...patch })
  it('round-trips positions between story and square (fractions, not pixels)', () => {
    const s = sticker({ x: 0.2, y: 0.8, w: 0.3, aspect: 0.5 })
    for (const format of ['story', 'square'] as CardFormat[]) {
      const back = stickerFromRect(stickerRect(s, format), format)
      expect(back.x).toBeCloseTo(s.x); expect(back.y).toBeCloseTo(s.y); expect(back.w).toBeCloseTo(s.w); expect(back.aspect).toBeCloseTo(s.aspect)
    }
    const story = stickerRect(s, 'story'), square = stickerRect(s, 'square')
    expect(story.width).toBe(square.width)
    expect(story.y + story.height / 2).toBeCloseTo(0.8 * 1920)
    expect(square.y + square.height / 2).toBeCloseTo(0.8 * 1080)
  })
  it('warns when a sticker covers the message, but not when it sits on the backdrop', async () => {
    const { canvas } = fakeCanvas()
    await renderCard(canvas, { body: 'brb', skin: 'classic', effect: 'none', icon: '🌙' }, 'story', {})
    const box = cardMessageBox(canvas)!
    expect(box).toBeTruthy()
    const onMessage = { ...sticker(), x: (box.x + box.width / 2) / 1080, y: (box.y + box.height / 2) / 1920 }
    expect(stickersCoverMessage([onMessage], box, 'story')).toBe(true)
    expect(stickersCoverMessage([sticker({ x: 0.15, y: 0.1 })], box, 'story')).toBe(false)
  })
  it('renders with 0 and with 12 stickers, and caps at 12', async () => {
    const image = { tag: 'sticker' } as unknown as CanvasImageSource
    for (const count of [0, MAX_STICKERS]) {
      const { canvas, drawn } = fakeCanvas()
      const stickers = Array.from({ length: count }, (_, i) => ({ x: (i % 4) / 4 + 0.1, y: 0.1 + Math.floor(i / 4) * 0.3, w: 0.15, aspect: 1, rotation: i * 10, flip: i % 2 === 0, image }))
      await renderCard(canvas, { body: 'brb', skin: 'luna-blue', effect: 'none', icon: '🌙', stickers }, 'square', {})
      expect(drawn.filter(item => item === image)).toHaveLength(count)
    }
    expect(canAddSticker(Array(11))).toBe(true)
    expect(canAddSticker(Array(12))).toBe(false)
  })
  it('saves only Web Treasures (your pictures stay on your device) and reads them back', () => {
    const list = [sticker({ x: 0.12345, rotation: 30, flip: true }), sticker({ key: 'm', source: { kind: 'mine', id: 'abc' } })]
    const saved = saveStickers(list)
    expect(saved).toEqual([{ t: 'star', x: 0.123, y: 0.5, w: 0.2, a: 1, r: 30, f: 1 }])
    const back = readSavedStickers(saved)
    expect(back[0]).toMatchObject({ source: { kind: 'treasure', id: 'star' }, x: 0.123, rotation: 30, flip: true })
    expect(readSavedStickers([{ t: '../evil', x: 0, y: 0, w: 1, a: 1 }, 'junk'])).toEqual([])
  })
  it('keeps stickers on the card and places new ones away from the message', () => {
    expect(tidySticker(sticker({ x: 2, y: -1, w: 5, rotation: 270 }))).toMatchObject({ x: 1, y: 0, w: 0.9, rotation: -90 })
    const first = newSticker({ kind: 'treasure', id: 'a' }, 2, 0)
    expect(first.y).toBeLessThan(0.2)
  })
  it('credits creators without file names', () => {
    expect(treasureCredit({ creator: 'glitterbabe (from download info)' })).toBe('by glitterbabe')
  })
})

// The remover needs OffscreenCanvas, createImageBitmap and ImageDecoder, which Node doesn't have;
// these stand-ins hold raw pixels so the real removeBackground code path runs.
type Pixels = { pixels: Uint8ClampedArray; width: number; height: number }
const blobs = new WeakMap<Blob, Pixels>()
function installImageStandIns(gifFrames?: Pixels[]) {
  class FakeImageData {
    data: Uint8ClampedArray; width: number; height: number
    constructor(data: Uint8ClampedArray, width: number, height: number) { this.data = data; this.width = width; this.height = height }
  }
  class FakeCanvas {
    width: number; height: number; buffer: Uint8ClampedArray
    constructor(width: number, height: number) { this.width = width; this.height = height; this.buffer = new Uint8ClampedArray(width * height * 4) }
    getContext() {
      return {
        drawImage: (src: { pixels: Uint8ClampedArray }) => this.buffer.set(src.pixels),
        getImageData: () => new FakeImageData(new Uint8ClampedArray(this.buffer), this.width, this.height),
        putImageData: (image: FakeImageData) => this.buffer.set(image.data),
      }
    }
    async convertToBlob(options: { type: string }) {
      const blob = new Blob(['png'], { type: options.type })
      blobs.set(blob, { pixels: new Uint8ClampedArray(this.buffer), width: this.width, height: this.height })
      return blob
    }
  }
  vi.stubGlobal('ImageData', FakeImageData)
  vi.stubGlobal('OffscreenCanvas', FakeCanvas)
  vi.stubGlobal('createImageBitmap', async (blob: Blob) => ({ ...blobs.get(blob)!, close() {} }))
  if (gifFrames) {
    const frames = gifFrames
    vi.stubGlobal('ImageDecoder', class {
      tracks = { ready: Promise.resolve(), selectedTrack: { frameCount: frames.length } }
      async decode({ frameIndex }: { frameIndex: number }) {
        const f = frames[frameIndex]
        return { image: { pixels: f.pixels, displayWidth: f.width, displayHeight: f.height, duration: 100000, close() {} } }
      }
      close() {}
    })
  }
}
/** A flat white 8×8 picture with a colored 4×4 square in the middle. */
function flat(color: [number, number, number]): Pixels {
  const pixels = new Uint8ClampedArray(8 * 8 * 4)
  for (let p = 0; p < 64; p++) {
    const x = p % 8, y = Math.floor(p / 8)
    pixels.set(x >= 2 && x < 6 && y >= 2 && y < 6 ? [...color, 255] : [255, 255, 255, 255], p * 4)
  }
  return { pixels, width: 8, height: 8 }
}

describe('your own picture as a sticker (background remover path)', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  it('clears a flat-background PNG and keeps the art', async () => {
    installImageStandIns()
    const input = new Blob(['x'], { type: 'image/png' })
    blobs.set(input, flat([220, 20, 30]))
    const out = await removeBackground(input)
    expect(out.blob.type).toBe('image/png')
    expect(out.cleared).toBe(48)
    const result = blobs.get(out.blob)!
    expect(result.pixels[3]).toBe(0)
    expect(result.pixels[(3 * 8 + 3) * 4 + 3]).toBe(255)
  })
  it('keeps a GIF animated (every frame processed)', async () => {
    installImageStandIns([flat([220, 20, 30]), flat([20, 120, 220])])
    const out = await removeBackground(new Blob(['GIF89a'], { type: 'image/gif' }))
    expect(out.blob.type).toBe('image/gif')
    expect(out.cleared).toBe(96)
    expect(new TextDecoder().decode(new Uint8Array(await out.blob.arrayBuffer()).slice(0, 6))).toBe('GIF89a')
  })
})
