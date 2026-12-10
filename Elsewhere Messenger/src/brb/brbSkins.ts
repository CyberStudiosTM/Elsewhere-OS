import { SKIN_FAMILIES, STARTER_SKINS, type SkinFamily, type StarterSkin } from '../skinmapper/stationerySkins'
import type { PatternKind } from '../skinmapper/patterns'
import { contrastRatio, parseColor } from '../skinmapper/contrast'

// brb.exe card skins. The five launch skins come first and are hand-made (Classic and Bubblegum
// Bloodbath follow the approved mockups in docs/away-message-maker/mock). Every other Elsewhere
// Messenger skin gets a card automatically: brbSkinFromStation() maps its palette, font and paper
// pattern from src/skinmapper/stationerySkins.ts, so new Messenger skins appear here by themselves.

export type BrbSkinId = string

/** A flat color, or a top-to-bottom gradient as [offset 0..1, color] stops. */
export type Paint = string | [number, string][]

export type BrbSkin = {
  id: BrbSkinId
  name: string
  free: boolean
  /** The skin-picker folder: 'brb.exe' for the five originals, otherwise the Messenger collection. */
  family: 'brb.exe' | SkinFamily
  /** Card backdrop behind the window. */
  backdrop: 'sky' | 'halftone' | 'candy' | 'signal' | 'checker' | 'pattern' | 'wash'
  /** 'pattern' backdrop: the skin's own paper pattern, drawn by skinmapper/patterns.ts. */
  pattern?: { kind: PatternKind; base: string; ink: string; size: number }
  /** 'wash' backdrop: a top→bottom gradient with a soft glow behind the window. */
  wash?: { top: string; bottom: string; glow: string }
  /** Sparkle color (the five originals use white). */
  sparkleColor?: string
  /** Window tilt in degrees (Bubblegum Bloodbath leans −2°). */
  tilt: number
  titleIcon: 'butterfly' | 'fish'
  window: {
    /** Rings drawn outside the border, outermost first: [width beyond the border, color]. */
    rings: [number, string][]
    border: string
    shadow: string
  }
  bar: Paint
  barText: string
  controls: { fill: Paint; close: Paint; border: string; glyph: string }
  body: Paint
  bodyDots?: string
  message: {
    font: string
    weight: string
    italic?: boolean
    fill: Paint
    stroke?: string
    shadow?: string
    letterSpacing?: number
  }
  /** Colors for the glitter text effect. */
  glitter: string[]
  meta: string
  badge: { fill: string; text: string; border: string }
  foot: { font: string; weight: string; color: string; shadow: string; shadowBlur: number; shadowY: number }
  sparkles: [string, string]
  sparkleGlow: string
  /** Colors for the brb.exe window chrome and toasts in this skin. */
  ui: { titlebar: string; titleText: string; panel: string; ink: string; accent: string; accentText: string; frame: string }
}

const SEGOE = "'Segoe UI', Nunito, 'Trebuchet MS', Tahoma, sans-serif"
const IMPACT = "Impact, Anton, 'Arial Black', sans-serif"
const BLACK = "'Arial Black', Nunito, 'Trebuchet MS', sans-serif"

const ORIGINAL_SKINS: BrbSkin[] = [
  {
    id: 'classic', name: 'Classic', free: true, family: 'brb.exe', backdrop: 'sky', tilt: 0, titleIcon: 'butterfly',
    window: { rings: [[6, '#ffffff']], border: '#0a3f9e', shadow: 'rgba(0,30,100,.45)' },
    bar: [[0, '#7bc7ff'], [0.09, '#2388ed'], [0.29, '#095bd0'], [0.64, '#003da5'], [1, '#0a52c4']],
    barText: '#ffffff',
    controls: { fill: [[0, '#6fb6ff'], [1, '#1d62d6']], close: [[0, '#ff8a6f'], [1, '#d8341c']], border: 'rgba(255,255,255,.85)', glyph: '#ffffff' },
    body: [[0, '#ffffff'], [1, '#e4f0ff']],
    message: { font: SEGOE, weight: '800', italic: true, fill: [[0, '#0f5fd6'], [1, '#062f80']] },
    glitter: ['#0f5fd6', '#2388ed', '#062f80', '#5aa8ff', '#0b3c8c', '#1d62d6'],
    meta: '#3d6fb8',
    badge: { fill: '#dff0ff', text: '#0b4fb0', border: '#8fc0f5' },
    foot: { font: SEGOE, weight: '800', color: '#ffffff', shadow: 'rgba(0,40,120,.7)', shadowBlur: 10, shadowY: 3 },
    sparkles: ['✦', '✧'], sparkleGlow: '#9fd6ff',
    ui: { titlebar: 'linear-gradient(#75c2ff, #0a59c8 45%, #0744a7)', titleText: '#ffffff', panel: '#ffffff', ink: '#142e4a', accent: '#0a59c8', accentText: '#ffffff', frame: '#0750b7' },
  },
  {
    id: 'bubblegum-bloodbath', name: 'Bubblegum Bloodbath', free: true, family: 'brb.exe', backdrop: 'halftone', tilt: -2, titleIcon: 'butterfly',
    window: { rings: [[10, '#ff2e95'], [6, '#ffffff']], border: '#8d0a52', shadow: 'rgba(120,0,60,.45)' },
    bar: [[0, '#ffb3dc'], [0.3, '#ff4fa8'], [0.7, '#d4157f'], [1, '#8d0a52']],
    barText: '#ffffff',
    controls: { fill: '#ff7cc4', close: '#2a0a1c', border: 'rgba(255,255,255,.85)', glyph: '#ffffff' },
    body: '#fff0f8', bodyDots: 'rgba(255,79,168,.18)',
    message: { font: IMPACT, weight: '400', fill: '#ff2e95', stroke: '#5c0434', shadow: '#5c0434', letterSpacing: 1 },
    glitter: ['#ff2e95', '#ffb3dc', '#ffffff', '#ff7cc4', '#d4157f', '#ffe3f2'],
    meta: '#b3166e',
    badge: { fill: '#2a0a1c', text: '#ff7cc4', border: '#ff2e95' },
    foot: { font: IMPACT, weight: '400', color: '#ffffff', shadow: '#8d0a52', shadowBlur: 0, shadowY: 3 },
    sparkles: ['✦', '♡'], sparkleGlow: '#ff9fd6',
    ui: { titlebar: 'linear-gradient(#ffb3dc, #ff4fa8 30%, #d4157f 70%, #8d0a52)', titleText: '#ffffff', panel: '#fff0f8', ink: '#5c0434', accent: '#d4157f', accentText: '#ffffff', frame: '#8d0a52' },
  },
  {
    id: 'candy-pack', name: 'Candy Pack', free: false, family: 'brb.exe', backdrop: 'candy', tilt: 1.5, titleIcon: 'butterfly',
    window: { rings: [[8, '#ffffff'], [4, '#c77dff']], border: '#ff5fa8', shadow: 'rgba(199,125,255,.45)' },
    bar: [[0, '#f6d0ff'], [0.4, '#ff8fcf'], [0.75, '#e8459f'], [1, '#ffadd9']],
    barText: '#ffffff',
    controls: { fill: '#ffd0ea', close: '#ff5fa8', border: '#ffffff', glyph: '#7a1450' },
    body: [[0, '#fff7fb'], [1, '#ffe3f2']], bodyDots: 'rgba(199,125,255,.16)',
    message: { font: BLACK, weight: '900', fill: '#ff5fa8', stroke: '#7a1450', shadow: '#c77dff' },
    glitter: ['#ff5fa8', '#c77dff', '#e8459f', '#ffb000', '#a86cf0', '#ff3f8e'],
    meta: '#a0417a',
    badge: { fill: '#ffffff', text: '#e8459f', border: '#ffb3dc' },
    foot: { font: BLACK, weight: '900', color: '#7a1450', shadow: '#ffffff', shadowBlur: 0, shadowY: 4 },
    sparkles: ['★', '♡'], sparkleGlow: '#ffb3dc',
    ui: { titlebar: 'linear-gradient(#f6d0ff, #ff8fcf 40%, #e8459f 75%, #ffadd9)', titleText: '#ffffff', panel: '#fff7fb', ink: '#4a0a2e', accent: '#e8459f', accentText: '#ffffff', frame: '#ff5fa8' },
  },
  {
    id: 'dead-signal', name: 'Dead Signal', free: false, family: 'brb.exe', backdrop: 'signal', tilt: 0, titleIcon: 'fish',
    window: { rings: [[5, '#54646e']], border: '#9eabb4', shadow: 'rgba(135,54,66,.6)' },
    bar: [[0, '#873642'], [1, '#321921']],
    barText: '#f3d6da',
    controls: { fill: '#321921', close: '#873642', border: '#9d505b', glyph: '#f3d6da' },
    body: [[0, '#1b242b'], [0.6, '#12191e'], [1, '#0b1218']],
    message: { font: SEGOE, weight: '700', fill: '#e8e7ea', shadow: '#ff2a3d' },
    glitter: ['#e8e7ea', '#ff2a3d', '#9eabb4', '#ffffff', '#873642', '#f3d6da'],
    meta: '#9eabb4',
    badge: { fill: '#321921', text: '#f3d6da', border: '#9d505b' },
    foot: { font: SEGOE, weight: '800', color: '#f3d6da', shadow: 'rgba(255,42,61,.75)', shadowBlur: 16, shadowY: 0 },
    sparkles: ['✦', '✝'], sparkleGlow: '#ff2a3d',
    ui: { titlebar: 'linear-gradient(#873642, #321921)', titleText: '#f3d6da', panel: '#12191e', ink: '#e8e7ea', accent: '#873642', accentText: '#f3d6da', frame: '#9eabb4' },
  },
  {
    id: 'deadly-good', name: 'Deadly Good', free: false, family: 'brb.exe', backdrop: 'checker', tilt: -1, titleIcon: 'butterfly',
    window: { rings: [[8, '#f0479f'], [4, '#141418']], border: '#8c93a3', shadow: 'rgba(255,79,178,.5)' },
    bar: [[0, '#ffffff'], [0.45, '#c9cdd6'], [0.55, '#7d8494'], [1, '#d9dde5']],
    barText: '#141418',
    controls: { fill: '#24242c', close: '#e0218a', border: '#8c93a3', glyph: '#f4f1f6' },
    body: '#1a1a20', bodyDots: 'rgba(255,122,196,.12)',
    message: { font: IMPACT, weight: '400', fill: '#ff7ac4', stroke: '#141418', shadow: '#f0479f', letterSpacing: 1 },
    glitter: ['#ff7ac4', '#ffffff', '#c9cdd6', '#f0479f', '#ffb3dd', '#7d8494'],
    meta: '#b8a9c2',
    badge: { fill: '#3a2133', text: '#ff7ac4', border: '#f0479f' },
    foot: { font: IMPACT, weight: '400', color: '#ffffff', shadow: '#f0479f', shadowBlur: 14, shadowY: 0 },
    sparkles: ['✦', '♡'], sparkleGlow: '#ff4fb2',
    ui: { titlebar: 'linear-gradient(#ffffff, #c9cdd6 45%, #7d8494 55%, #d9dde5)', titleText: '#141418', panel: '#1a1a20', ink: '#f4f1f6', accent: '#f0479f', accentText: '#ffffff', frame: '#8c93a3' },
  },
]

// ── Every other Elsewhere skin, generated from its Messenger palette ─────────────────────────────

type Style = Record<string, string | number | object | undefined>
const slotStyle = (skin: StarterSkin, slot: string): Style => {
  const states = skin.theme.slots?.[slot] || {}
  return { ...(states.normal || {}), ...(states.active || {}) } as Style
}
const str = (value: unknown) => typeof value === 'string' ? value : undefined
const hex = (value: unknown) => {
  const text = str(value)
  return text && parseColor(text) ? text : undefined
}

/** CSS `linear-gradient(...)` stops (or a plain color) as Paint stops. */
export function gradientStops(css: string | undefined, fallback: string): [number, string][] {
  if (!css) return [[0, fallback], [1, fallback]]
  if (parseColor(css)) return [[0, css], [1, css]]
  const stops = [...css.matchAll(/(#[0-9a-f]{3,8}|rgba?\([^)]*\))\s+(\d+(?:\.\d+)?)%/gi)].map(m => [Number(m[2]) / 100, m[1]] as [number, string])
  return stops.length >= 2 ? stops : [[0, fallback], [1, fallback]]
}

/** Picks the first candidate that reads at `min`:1 on `bg`, or the best one if none do. */
export function readable(bg: string, min: number, ...candidates: (string | undefined)[]) {
  const back = parseColor(bg)
  const list = [...candidates.filter((c): c is string => Boolean(c && parseColor(c))), '#000000', '#ffffff']
  if (!back) return list[0]
  let best = list[0], bestRatio = 0
  for (const color of list) {
    const ratio = contrastRatio(parseColor(color)!, back)
    if (ratio >= min) return color
    if (ratio > bestRatio) { best = color; bestRatio = ratio }
  }
  return best
}

const isDark = (color: string) => {
  const rgb = parseColor(color)
  return rgb ? contrastRatio(rgb, [255, 255, 255]) > contrastRatio(rgb, [0, 0, 0]) : false
}
const fontStack = (font: string | undefined) => {
  const name = (font || 'Segoe UI').replace(/['"]/g, '').trim()
  if (/comic|^cursive$/i.test(name)) return "'Segoe UI', Nunito, Tahoma, sans-serif"
  return `'${name}', 'Segoe UI', Nunito, Tahoma, sans-serif`
}

/** Turns a Messenger skin (STARTER_SKINS entry) into a brb card skin. Account skin unless `free`. */
export function brbSkinFromStation(key: string, source: StarterSkin = STARTER_SKINS[key]): BrbSkin {
  const frame = slotStyle(source, 'window.frame')
  const title = slotStyle(source, 'window.titlebar')
  const send = slotStyle(source, 'chat.send')
  const close = slotStyle(source, 'window.controls.close')
  const minimize = slotStyle(source, 'window.controls.minimize')
  const heading = slotStyle(source, 'buddy.group.heading')
  const status = slotStyle(source, 'buddy.profile.status')
  const row = slotStyle(source, 'buddy.contact.row')
  const ink = hex(source.theme.tokens.textColor) || '#142e4a'
  const panel = hex(frame.background) || '#ffffff'
  const border = hex(frame.borderColor) || ink
  const titleCss = str(title.background)
  const bar = gradientStops(titleCss, hex(heading.background) || border)
  const barMid = bar[Math.floor(bar.length / 2)][1]
  const barText = readable(barMid, 3, hex(title.textColor), ink)
  const accentCss = str(send.background)
  const accentStops = gradientStops(accentCss, border)
  const accent = accentStops[Math.min(2, accentStops.length - 1)][1]
  const accentText = readable(accent, 4.5, hex(send.textColor), ink)
  const muted = hex(status.textColor) || hex(row.mutedTextColor) || ink
  const dark = isDark(panel)
  const font = fontStack(str(source.theme.tokens.fontFamily))
  const glow = (str(frame.shadow)?.match(/#[0-9a-f]{6,8}|rgba?\([^)]*\)/i) || [])[0] || (dark ? accent : 'rgba(0,30,80,.35)')
  const pattern = source.patterns[0]
  const glass = bar.map(([, color]) => color)
  const backdrop: BrbSkin['backdrop'] = pattern ? 'pattern' : 'wash'
  const wash = dark
    ? { top: panel, bottom: hex(slotStyle(source, 'buddy.contacts').background) || panel, glow }
    : { top: glass[0], bottom: glass[Math.min(2, glass.length - 1)], glow: border }
  const behindFoot = pattern ? pattern.base : wash.bottom
  const message = readable(panel, 4.5, ink)
  const controlFill = gradientStops(str(minimize.background), panel)
  return {
    id: key, name: source.label, free: false, family: source.family, backdrop, tilt: 0, titleIcon: 'butterfly',
    ...(pattern ? { pattern: { kind: pattern.kind, base: pattern.base, ink: pattern.ink, size: pattern.size || 32 } } : { wash }),
    sparkleColor: readable(behindFoot, 1.6, border, accent),
    window: { rings: [[6, dark ? border : '#ffffff']], border, shadow: dark ? glow : 'rgba(0,30,80,.35)' },
    bar, barText,
    controls: { fill: controlFill, close: hex(close.background) || '#e0452f', border: dark ? border : 'rgba(255,255,255,.85)',
      glyph: readable(controlFill[Math.floor(controlFill.length / 2)][1], 3, barText, ink) },
    body: panel,
    message: { font, weight: '800', fill: message, shadow: dark ? glow : undefined },
    glitter: [message, readable(panel, 3, accent, border), readable(panel, 3, border, message), message, readable(panel, 3, accent), readable(panel, 3, muted)],
    meta: readable(panel, 4.5, muted, ink),
    badge: { fill: accent, text: accentText, border },
    foot: { font, weight: '800', color: readable(behindFoot, 4.5, isDark(behindFoot) ? '#ffffff' : ink), shadow: isDark(behindFoot) ? 'rgba(0,0,0,.6)' : 'rgba(255,255,255,.8)', shadowBlur: 8, shadowY: 2 },
    sparkles: ['✦', '✧'], sparkleGlow: dark ? glow : '#ffffff',
    ui: { titlebar: titleCss || barMid, titleText: barText, panel, ink: message, accent, accentText, frame: border },
  }
}

const ORIGINAL_IDS = new Set(ORIGINAL_SKINS.map(skin => skin.id))
/** Collection order follows the Messenger Skins menu (SKIN_FAMILIES). */
const GENERATED_SKINS: BrbSkin[] = SKIN_FAMILIES.flatMap(({ family }) => Object.entries(STARTER_SKINS)
  .filter(([key, skin]) => skin.family === family && !ORIGINAL_IDS.has(key))
  .map(([key]) => brbSkinFromStation(key)))

export const BRB_SKINS: BrbSkin[] = [...ORIGINAL_SKINS, ...GENERATED_SKINS]

/** Skin-picker folders: the five brb.exe originals, then the Messenger collections. */
export const BRB_SKIN_GROUPS: { id: string; name: string; skins: BrbSkin[] }[] = [
  { id: 'brb.exe', name: 'brb.exe originals', skins: ORIGINAL_SKINS },
  ...SKIN_FAMILIES.map(({ family, name }) => ({ id: family, name, skins: GENERATED_SKINS.filter(skin => skin.family === family) })).filter(group => group.skins.length),
]

const BY_ID = new Map(BRB_SKINS.map(skin => [skin.id, skin]))
export function brbSkin(id: string | undefined): BrbSkin {
  return (id && BY_ID.get(id)) || BRB_SKINS[0]
}

/** Members-only skins are locked until you sign in to a (free) Elsewhere account. */
export function isSkinLocked(skin: BrbSkin, signedIn: boolean) {
  return !skin.free && !signedIn
}
