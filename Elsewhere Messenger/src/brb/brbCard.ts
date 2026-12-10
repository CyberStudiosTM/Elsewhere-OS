import { applyTextEffect, wavyOffset, type BrbEffect } from './brbEffects'
import { brbSkin, type BrbSkin, type Paint } from './brbSkins'
import { drawPattern } from '../skinmapper/patterns'

// Draws a brb.exe away card to a <canvas>: story 1080×1920 or square 1080×1080. The story layout
// follows docs/away-message-maker/mock/card.css exactly (window at 80px sides, 560px from the top,
// 96px title bar, 72px message, footer at 1690px); the square post is the same window, tighter.

export type CardFormat = 'story' | 'square'
export const CARD_SIZES: Record<CardFormat, { width: number; height: number }> = {
  story: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
}

export type CardInput = {
  body: string
  skin: string
  effect: BrbEffect
  icon: string
  /** Signed-in @handle (without @), or nothing for "someone is away". */
  handle?: string | null
  nowPlaying?: string
  since?: string
  autoReply?: boolean
  /** Stickers drawn on top of the card (see stickerRect). */
  stickers?: CardSticker[]
}

export type CardAssets = { wallpaper?: CanvasImageSource & { width: number; height: number }; butterfly?: CanvasImageSource; fish?: CanvasImageSource }

type Layout = {
  winX: number; winW: number; winTop?: number; barH: number; radius: number
  padTop: number; padX: number; padBottom: number
  icon: number; msgGap: number; msgSize: number; minMsg: number
  metaGap: number; metaSize: number; metaLineGap: number
  badgeGap: number; badgeSize: number; badgePadX: number; badgePadY: number
  footTop: number; footSize: number; smallSize: number; maxBottom: number; minTop: number
  titleSize: number; butterfly: number; ctlW: number; ctlH: number; ctlGlyph: number
  sparkles: [number, number, number][]
}

const LAYOUTS: Record<CardFormat, Layout> = {
  story: {
    winX: 80, winW: 920, winTop: 560, barH: 96, radius: 18, padTop: 80, padX: 64, padBottom: 70,
    icon: 110, msgGap: 36, msgSize: 72, minMsg: 36, metaGap: 40, metaSize: 34, metaLineGap: 14,
    badgeGap: 36, badgeSize: 30, badgePadX: 28, badgePadY: 12,
    footTop: 1690, footSize: 40, smallSize: 30, maxBottom: 1640, minTop: 200,
    titleSize: 40, butterfly: 62, ctlW: 54, ctlH: 50, ctlGlyph: 30,
    sparkles: [[120, 400, 70], [900, 1380, 54]],
  },
  square: {
    winX: 80, winW: 920, barH: 84, radius: 18, padTop: 46, padX: 56, padBottom: 46,
    icon: 88, msgGap: 22, msgSize: 60, minMsg: 30, metaGap: 24, metaSize: 30, metaLineGap: 8,
    badgeGap: 22, badgeSize: 26, badgePadX: 24, badgePadY: 10,
    footTop: 962, footSize: 36, smallSize: 26, maxBottom: 930, minTop: 60,
    titleSize: 36, butterfly: 54, ctlW: 48, ctlH: 44, ctlGlyph: 26,
    sparkles: [[90, 70, 56], [960, 900, 44]],
  },
}

const UI_FONT = "'Segoe UI', Nunito, Tahoma, 'Trebuchet MS', sans-serif"
const EMOJI_FONT = "'Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', sans-serif"

export function cardTitle(handle?: string | null) {
  return handle ? `@${handle} is away` : 'someone is away'
}
export function cardFooter(handle?: string | null): [string, string] {
  return handle ? [`@${handle} on elsewhere ✦`, 'made with brb.exe'] : ['made on elsewhere ✦', 'brb.exe']
}
export function cardMeta(input: Pick<CardInput, 'nowPlaying' | 'since'>) {
  const lines: string[] = []
  if (input.nowPlaying?.trim()) lines.push(`♫ now playing: ${input.nowPlaying.trim()}`)
  if (input.since?.trim()) lines.push(`away since ${input.since.trim()}`)
  return lines
}

/** Greedy word wrap; words longer than a line are split by character. */
export function wrapLines(measure: (text: string) => number, text: string, maxWidth: number) {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const attempt = line ? line + ' ' + word : word
    if (measure(attempt) <= maxWidth) { line = attempt; continue }
    if (line) lines.push(line)
    if (measure(word) <= maxWidth) { line = word; continue }
    line = ''
    for (const char of Array.from(word)) {
      if (line && measure(line + char) > maxWidth) { lines.push(line); line = char } else line += char
    }
  }
  if (line) lines.push(line)
  return lines
}

const messageFont = (skin: BrbSkin, size: number) =>
  `${skin.message.italic ? 'italic ' : ''}${skin.message.weight} ${size}px ${skin.message.font}`

/** Waits for web fonts (so the first card isn't drawn in a fallback font). */
export async function waitForCardFonts(skin: BrbSkin) {
  if (typeof document === 'undefined' || !document.fonts) return
  const sample = 'away ✦'
  await Promise.all([messageFont(skin, 72), `700 40px ${UI_FONT}`, `600 34px ${UI_FONT}`, `${skin.foot.weight} 40px ${skin.foot.font}`]
    .map(font => document.fonts.load(font, sample).catch(() => [])))
  await document.fonts.ready
}

function loadImage(src: string): Promise<HTMLImageElement | undefined> {
  if (typeof Image === 'undefined') return Promise.resolve(undefined)
  return new Promise(resolve => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(undefined)
    img.src = src
  })
}
let assetCache: Promise<CardAssets> | undefined
export function loadCardAssets(): Promise<CardAssets> {
  assetCache ??= Promise.all([
    loadImage(`${import.meta.env.BASE_URL}elsewhere-desktop.webp`),
    loadImage('/approved/glass-butterfly.png'),
    loadImage('/approved/dead-signal/branding/skeletal-fish.png'),
  ]).then(([wallpaper, butterfly, fish]) => ({ wallpaper, butterfly, fish }))
  return assetCache
}

function paint(ctx: CanvasRenderingContext2D, value: Paint, top: number, bottom: number, x0 = 0, x1 = 0) {
  if (typeof value === 'string') return value
  const gradient = ctx.createLinearGradient(x0, top, x1, bottom)
  for (const [offset, color] of value) gradient.addColorStop(offset, color)
  return gradient
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function dots(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number, step: number, r: number) {
  ctx.fillStyle = color
  ctx.beginPath()
  for (let dy = step / 2; dy < h; dy += step) {
    for (let dx = step / 2; dx < w; dx += step) { ctx.moveTo(x + dx + r, y + dy); ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2) }
  }
  ctx.fill()
}

/** Small deterministic random numbers, so a card looks the same every time it's drawn. */
function seeded(text: string) {
  let seed = 2166136261
  for (const char of text) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619)
  return () => { seed = Math.imul(seed ^ (seed >>> 15), 2246822507); seed = Math.imul(seed ^ (seed >>> 13), 3266489909); return ((seed ^= seed >>> 16) >>> 0) / 4294967296 }
}

function backdrop(ctx: CanvasRenderingContext2D, skin: BrbSkin, w: number, h: number, assets: CardAssets) {
  if (skin.backdrop === 'sky') {
    const img = assets.wallpaper
    if (img && img.width && img.height) {
      // background: 75% 50% / auto <card height>
      let scale = h / img.height
      if (img.width * scale < w) scale = w / img.width
      const dw = img.width * scale, dh = img.height * scale
      ctx.drawImage(img, (w - dw) * 0.75, (h - dh) * 0.5, dw, dh)
    } else {
      ctx.fillStyle = paint(ctx, [[0, '#1d6fe0'], [0.6, '#5fb2ff'], [1, '#2f8fe0']], 0, h)
      ctx.fillRect(0, 0, w, h)
    }
    ctx.fillStyle = paint(ctx, [[0, 'rgba(10,70,190,.25)'], [0.35, 'rgba(255,255,255,0)'], [1, 'rgba(4,50,140,.35)']], 0, h)
    ctx.fillRect(0, 0, w, h)
  } else if (skin.backdrop === 'halftone') {
    ctx.fillStyle = paint(ctx, [[0, '#ff9bd2'], [0.55, '#ff4fa8'], [1, '#c4127a']], 0, h)
    ctx.fillRect(0, 0, w, h)
    dots(ctx, 'rgba(255,255,255,.35)', 0, 0, w, h, 22, 3)
  } else if (skin.backdrop === 'candy') {
    ctx.fillStyle = paint(ctx, [[0, '#ffe9f4'], [1, '#f3dcff']], 0, h)
    ctx.fillRect(0, 0, w, h)
    ctx.save()
    ctx.fillStyle = 'rgba(255,143,207,.28)'
    ctx.beginPath()
    for (let x = -h; x < w; x += 120) { ctx.moveTo(x, 0); ctx.lineTo(x + 60, 0); ctx.lineTo(x + 60 + h, h); ctx.lineTo(x + h, h); ctx.closePath() }
    ctx.fill()
    ctx.restore()
    const rand = seeded('candy' + w + h)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = ['#ff5fa8', '#c77dff', '#ffd84a', '#ffffff'][i % 4]
      ctx.font = `${Math.round(26 + rand() * 30)}px ${UI_FONT}`
      ctx.fillText(['♡', '★', '✦', '♡'][i % 4], rand() * w, rand() * h)
    }
  } else if (skin.backdrop === 'signal') {
    ctx.fillStyle = '#0b1218'
    ctx.fillRect(0, 0, w, h)
    const glow = ctx.createRadialGradient(w / 2, h * 0.48, 40, w / 2, h * 0.48, h * 0.62)
    glow.addColorStop(0, 'rgba(135,54,66,.75)')
    glow.addColorStop(1, 'rgba(11,18,24,0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(255,255,255,.035)'
    for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 2)
  } else if (skin.backdrop === 'checker') {
    ctx.fillStyle = '#121216'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#1d1d25'
    for (let y = 0; y < h; y += 60) for (let x = (y / 60) % 2 ? 60 : 0; x < w; x += 120) ctx.fillRect(x, y, 60, 60)
    const glow = ctx.createRadialGradient(w / 2, h * 0.45, 60, w / 2, h * 0.45, h * 0.6)
    glow.addColorStop(0, 'rgba(255,79,178,.4)')
    glow.addColorStop(1, 'rgba(18,18,22,0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, w, h)
  } else if (skin.backdrop === 'pattern' && skin.pattern) {
    // The skin's own paper pattern (skinmapper/patterns.ts), scaled up for a 1080px card.
    const { kind, base, ink, size } = skin.pattern
    const scale = 2.5, tile = size * scale
    ctx.fillStyle = base
    ctx.fillRect(0, 0, w, h)
    for (let ty = 0; ty < h; ty += tile) for (let tx = 0; tx < w; tx += tile) {
      ctx.save()
      ctx.translate(tx, ty)
      ctx.scale(scale, scale)
      drawPattern(ctx, kind, size, base, ink)
      ctx.restore()
    }
  } else if (skin.wash) {
    ctx.fillStyle = paint(ctx, [[0, skin.wash.top], [1, skin.wash.bottom]], 0, h)
    ctx.fillRect(0, 0, w, h)
    ctx.save()
    ctx.globalAlpha = 0.45
    const glow = ctx.createRadialGradient(w / 2, h * 0.47, 60, w / 2, h * 0.47, h * 0.55)
    glow.addColorStop(0, skin.wash.glow)
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
  }
}

type Measured = { size: number; lines: string[]; metas: string[]; height: number; lineHeight: number; metaLine: number; badgeH: number }

function measure(ctx: CanvasRenderingContext2D, skin: BrbSkin, L: Layout, text: string, metas: string[], badge: boolean): Measured {
  const maxWidth = L.winW - 8 - L.padX * 2
  const metaLine = Math.round(L.metaSize * 1.33)
  const badgeH = Math.round(L.badgeSize * 1.33) + L.badgePadY * 2 + 4
  let size = L.msgSize
  for (;;) {
    ctx.font = messageFont(skin, size)
    const lines = wrapLines(part => ctx.measureText(part).width, text, maxWidth)
    const lineHeight = Math.round(size * 1.25)
    const height = 4 + L.barH + L.padTop + L.icon + L.msgGap + lines.length * lineHeight
      + (metas.length ? L.metaGap + metas.length * metaLine + (metas.length - 1) * L.metaLineGap : 0)
      + (badge ? L.badgeGap + badgeH : 0) + L.padBottom + 4
    const top = L.winTop ?? Math.max(L.minTop, Math.round((L.maxBottom + L.minTop - height) / 2))
    if (top + height <= L.maxBottom || size <= L.minMsg) return { size, lines, metas, height, lineHeight, metaLine, badgeH }
    size -= 4
  }
}

function drawMessageLine(ctx: CanvasRenderingContext2D, line: string, cx: number, y: number, size: number, wavy: boolean, draw: (text: string, x: number, y: number) => void) {
  if (!wavy) { ctx.textAlign = 'center'; draw(line, cx, y); return }
  const chars = Array.from(line)
  let x = cx - ctx.measureText(line).width / 2
  ctx.textAlign = 'left'
  chars.forEach((char, i) => {
    draw(char, x, y + wavyOffset(i, size))
    x += ctx.measureText(char).width
  })
}

/** Draws the card into this canvas (resizing it) and returns the canvas. */
export async function renderCard(canvas: HTMLCanvasElement, input: CardInput, format: CardFormat, assets?: CardAssets) {
  const skin = brbSkin(input.skin)
  await waitForCardFonts(skin)
  const art = assets ?? await loadCardAssets()
  const { width: W, height: H } = CARD_SIZES[format]
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Your browser can’t draw cards right now.')
  const L = LAYOUTS[format]
  const text = applyTextEffect(input.body, input.effect) || 'brb'
  const metas = cardMeta(input)
  const m = measure(ctx, skin, L, text, metas, Boolean(input.autoReply))
  const top = L.winTop ?? Math.max(L.minTop, Math.round((L.maxBottom + L.minTop - m.height) / 2))
  const x = L.winX, w = L.winW, h = m.height, cx = x + w / 2

  ctx.clearRect(0, 0, W, H)
  backdrop(ctx, skin, W, H, art)

  ctx.save()
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.shadowColor = skin.sparkleGlow
  ctx.shadowBlur = 18
  ctx.fillStyle = skin.sparkleColor || '#ffffff'
  L.sparkles.forEach(([sx, sy, size], i) => {
    ctx.font = `${size}px ${UI_FONT}`
    ctx.fillText(skin.sparkles[i], sx + size / 2, sy + size * 0.6)
  })
  ctx.restore()

  ctx.save()
  if (skin.tilt) {
    ctx.translate(cx, top + h / 2)
    ctx.rotate(skin.tilt * Math.PI / 180)
    ctx.translate(-cx, -(top + h / 2))
  }
  // Shadow, rings (outermost first), border, then the inside.
  const outer = skin.window.rings[0]?.[0] ?? 0
  ctx.save()
  ctx.shadowColor = skin.window.shadow
  ctx.shadowBlur = 90
  ctx.shadowOffsetY = 40
  ctx.fillStyle = skin.window.rings[0]?.[1] ?? skin.window.border
  roundRect(ctx, x - outer, top - outer, w + outer * 2, h + outer * 2, L.radius + outer)
  ctx.fill()
  ctx.restore()
  for (const [grow, color] of skin.window.rings) {
    ctx.fillStyle = color
    roundRect(ctx, x - grow, top - grow, w + grow * 2, h + grow * 2, L.radius + grow)
    ctx.fill()
  }
  ctx.fillStyle = skin.window.border
  roundRect(ctx, x, top, w, h, L.radius)
  ctx.fill()

  const ix = x + 4, iy = top + 4, iw = w - 8, ih = h - 8
  ctx.save()
  roundRect(ctx, ix, iy, iw, ih, L.radius - 4)
  ctx.clip()
  ctx.fillStyle = paint(ctx, skin.bar, iy, iy + L.barH)
  ctx.fillRect(ix, iy, iw, L.barH)
  const bodyTop = iy + L.barH
  ctx.fillStyle = paint(ctx, skin.body, bodyTop, iy + ih)
  ctx.fillRect(ix, bodyTop, iw, ih - L.barH)
  if (skin.bodyDots) dots(ctx, skin.bodyDots, ix, bodyTop, iw, ih - L.barH, 16, 2)
  ctx.restore()

  // Title bar: icon, "@handle is away", minimize / maximize / close.
  const barMid = iy + L.barH / 2
  const icon = skin.titleIcon === 'fish' ? art.fish : art.butterfly
  let tx = ix + 24
  if (icon) {
    const iconH = L.butterfly * (skin.titleIcon === 'fish' ? 0.62 : 0.78)
    ctx.drawImage(icon, tx, barMid - iconH / 2, L.butterfly, iconH)
  }
  tx += L.butterfly + 18
  const controlsW = L.ctlW * 3 + 16
  const controlsX = ix + iw - 24 - controlsW
  ctx.font = `700 ${L.titleSize}px ${UI_FONT}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  let title = cardTitle(input.handle)
  while (title.length > 4 && ctx.measureText(title).width > controlsX - tx - 16) title = title.slice(0, -2).trimEnd() + '…'
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,.35)'
  ctx.shadowOffsetY = 2
  ctx.fillStyle = skin.barText
  ctx.fillText(title, tx, barMid + 1)
  ctx.restore()
  ;['_', '□', '✕'].forEach((glyph, i) => {
    const bx = controlsX + i * (L.ctlW + 8), by = barMid - L.ctlH / 2
    ctx.fillStyle = paint(ctx, i === 2 ? skin.controls.close : skin.controls.fill, by, by + L.ctlH)
    roundRect(ctx, bx, by, L.ctlW, L.ctlH, 8)
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = skin.controls.border
    roundRect(ctx, bx + 1, by + 1, L.ctlW - 2, L.ctlH - 2, 7)
    ctx.stroke()
    ctx.fillStyle = skin.controls.glyph
    ctx.font = `700 ${L.ctlGlyph}px Tahoma, ${UI_FONT}`
    ctx.textAlign = 'center'
    ctx.fillText(glyph, bx + L.ctlW / 2, by + L.ctlH / 2 + (glyph === '_' ? -4 : 1))
  })

  // Body: icon, message, meta lines, auto-reply badge.
  let y = bodyTop + L.padTop
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `${L.icon}px ${EMOJI_FONT}`
  ctx.fillStyle = '#000000'
  ctx.fillText(input.icon || '🌙', cx, y + L.icon / 2)
  y += L.icon + L.msgGap

  ctx.font = messageFont(skin, m.size)
  const blockTop = y, blockBottom = y + m.lines.length * m.lineHeight
  const glitter = input.effect === 'glitter'
  const wavy = input.effect === 'wavy'
  const fill = glitter
    ? (() => {
        const g = ctx.createLinearGradient(x + 40, blockTop, x + w - 40, blockBottom)
        skin.glitter.forEach((color, i) => g.addColorStop(i / (skin.glitter.length - 1), color))
        return g
      })()
    : paint(ctx, skin.message.fill, blockTop, blockBottom)
  const strokeW = Math.max(2, Math.round(m.size / 24))
  const shadowShift = Math.max(3, Math.round(m.size / 14))
  m.lines.forEach((line, row) => {
    const ly = y + row * m.lineHeight + m.lineHeight / 2
    if (skin.message.shadow) {
      ctx.save()
      if (skin.message.stroke) {
        // Hard drop shadow (text-shadow 5px 5px 0) for outlined skins; a glow for the others.
        ctx.fillStyle = skin.message.shadow
        ctx.strokeStyle = skin.message.shadow
        ctx.lineWidth = strokeW
        ctx.lineJoin = 'round'
        drawMessageLine(ctx, line, cx + shadowShift, ly + shadowShift, m.size, wavy, (t, tx2, ty) => { ctx.strokeText(t, tx2, ty); ctx.fillText(t, tx2, ty) })
      } else {
        ctx.shadowColor = skin.message.shadow
        ctx.shadowBlur = 24
        ctx.fillStyle = fill
        drawMessageLine(ctx, line, cx, ly, m.size, wavy, (t, tx2, ty) => ctx.fillText(t, tx2, ty))
      }
      ctx.restore()
    }
    ctx.fillStyle = fill
    if (skin.message.stroke) {
      ctx.strokeStyle = skin.message.stroke
      ctx.lineWidth = strokeW
      ctx.lineJoin = 'round'
    }
    drawMessageLine(ctx, line, cx, ly, m.size, wavy, (t, tx2, ty) => {
      if (skin.message.stroke) ctx.strokeText(t, tx2, ty)
      ctx.fillText(t, tx2, ty)
    })
  })
  if (glitter) {
    const rand = seeded(text)
    ctx.save()
    ctx.textAlign = 'center'
    ctx.shadowColor = '#ffffff'
    ctx.shadowBlur = 12
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = i % 3 ? '#ffffff' : skin.glitter[1]
      ctx.font = `${Math.round(m.size * (0.28 + rand() * 0.32))}px ${UI_FONT}`
      ctx.fillText(i % 2 ? '✦' : '✧', x + 50 + rand() * (w - 100), blockTop - 10 + rand() * (blockBottom - blockTop + 20))
    }
    ctx.restore()
  }
  y = blockBottom
  const textWidth = Math.max(...m.lines.map(line => ctx.measureText(line).width))
  const tiltPad = skin.tilt ? Math.abs(Math.sin(skin.tilt * Math.PI / 180)) * textWidth / 2 : 0
  const messageBox: Rect = { x: cx - textWidth / 2 - 8, y: blockTop - 6 - tiltPad, width: textWidth + 16, height: blockBottom - blockTop + 12 + tiltPad * 2 }
  if (m.metas.length) {
    y += L.metaGap
    ctx.font = `600 ${L.metaSize}px ${UI_FONT}`
    ctx.fillStyle = skin.meta
    ctx.textAlign = 'center'
    m.metas.forEach((line, i) => {
      let shown = line
      while (shown.length > 8 && ctx.measureText(shown).width > w - 8 - L.padX * 2) shown = shown.slice(0, -2) + '…'
      ctx.fillText(shown, cx, y + i * (m.metaLine + L.metaLineGap) + m.metaLine / 2)
    })
    y += m.metas.length * m.metaLine + (m.metas.length - 1) * L.metaLineGap
  }

  if (input.autoReply) {
    y += L.badgeGap
    const label = '✦ auto-reply is on'
    ctx.font = `700 ${L.badgeSize}px ${UI_FONT}`
    const bw = ctx.measureText(label).width + L.badgePadX * 2 + 4
    roundRect(ctx, cx - bw / 2, y, bw, m.badgeH, m.badgeH / 2)
    ctx.fillStyle = skin.badge.fill
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = skin.badge.border
    roundRect(ctx, cx - bw / 2 + 1, y + 1, bw - 2, m.badgeH - 2, m.badgeH / 2)
    ctx.stroke()
    ctx.fillStyle = skin.badge.text
    ctx.fillText(label, cx, y + m.badgeH / 2 + 1)
  }
  ctx.restore()

  // Footer under the window.
  const [big, small] = cardFooter(input.handle)
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.shadowColor = skin.foot.shadow
  ctx.shadowBlur = skin.foot.shadowBlur
  ctx.shadowOffsetY = skin.foot.shadowY
  ctx.fillStyle = skin.foot.color
  ctx.font = `${skin.foot.weight} ${L.footSize}px ${skin.foot.font}`
  ctx.fillText(big, W / 2, L.footTop)
  ctx.globalAlpha = 0.9
  ctx.font = `${skin.foot.weight === '400' ? '400' : '600'} ${L.smallSize}px ${skin.foot.font}`
  ctx.fillText(small, W / 2, L.footTop + L.footSize * 1.2 + 8)
  ctx.restore()

  for (const sticker of input.stickers || []) {
    if (!sticker.image) continue
    const r = stickerRect(sticker, format)
    ctx.save()
    ctx.translate(r.x + r.width / 2, r.y + r.height / 2)
    if (sticker.rotation) ctx.rotate(sticker.rotation * Math.PI / 180)
    if (sticker.flip) ctx.scale(-1, 1)
    ctx.drawImage(sticker.image, -r.width / 2, -r.height / 2, r.width, r.height)
    ctx.restore()
  }
  messageBoxes.set(canvas, messageBox)
  return canvas
}

// ── Stickers ───────────────────────────────────────────────────────────────────────────────────
// Positions are fractions of the card (x, y = sticker center; w = width as a fraction of the card
// width, which is 1080 in both formats), so one layout works for the story and the square post.

export type Rect = { x: number; y: number; width: number; height: number }
export type CardSticker = {
  x: number; y: number; w: number
  /** Height ÷ width of the picture. */
  aspect: number
  rotation?: number
  flip?: boolean
  image?: CanvasImageSource
}
export const MAX_STICKERS = 12

/** A sticker's box on the card, in pixels (before rotation). */
export function stickerRect(sticker: Pick<CardSticker, 'x' | 'y' | 'w' | 'aspect'>, format: CardFormat): Rect {
  const { width: W, height: H } = CARD_SIZES[format]
  const width = sticker.w * W, height = width * sticker.aspect
  return { x: sticker.x * W - width / 2, y: sticker.y * H - height / 2, width, height }
}
/** Pixels back to card fractions (the inverse of stickerRect). */
export function stickerFromRect(rect: Rect, format: CardFormat): Pick<CardSticker, 'x' | 'y' | 'w' | 'aspect'> {
  const { width: W, height: H } = CARD_SIZES[format]
  return { x: (rect.x + rect.width / 2) / W, y: (rect.y + rect.height / 2) / H, w: rect.width / W, aspect: rect.height / rect.width }
}

const messageBoxes = new WeakMap<HTMLCanvasElement, Rect>()
/** Where the away message was drawn on this canvas by the last renderCard (pixels). */
export function cardMessageBox(canvas: HTMLCanvasElement) {
  return messageBoxes.get(canvas)
}

/** True when any sticker (rotated box included) overlaps the message text. */
export function stickersCoverMessage(stickers: CardSticker[], box: Rect, format: CardFormat) {
  return stickers.some(sticker => {
    const r = stickerRect(sticker, format)
    const angle = ((sticker.rotation || 0) * Math.PI) / 180
    const bw = Math.abs(r.width * Math.cos(angle)) + Math.abs(r.height * Math.sin(angle))
    const bh = Math.abs(r.width * Math.sin(angle)) + Math.abs(r.height * Math.cos(angle))
    const cx = r.x + r.width / 2, cy = r.y + r.height / 2
    // Small art that only grazes the edge is fine: require a real overlap (8px).
    return cx + bw / 2 > box.x + 8 && cx - bw / 2 < box.x + box.width - 8 && cy + bh / 2 > box.y + 8 && cy - bh / 2 < box.y + box.height - 8
  })
}

export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('The card couldn’t be saved.')), 'image/png'))
}

export function cardFileName(format: CardFormat) {
  return format === 'story' ? 'brb-away-story.png' : 'brb-away-square.png'
}
