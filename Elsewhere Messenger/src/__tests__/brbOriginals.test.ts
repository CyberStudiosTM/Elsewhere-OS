import { describe, expect, it } from 'vitest'
import { renderCard, type CardFormat, type CardInput } from '../brb/brbCard'

// Records every drawing call and property the card renderer makes, so the five hand-made brb skins
// can be checked against a stored snapshot: same calls in the same order = the same pixels.
function recordingCanvas() {
  const log: string[] = []
  const fmt = (value: unknown): string => typeof value === 'number' ? String(Math.round(value * 1000) / 1000)
    : typeof value === 'string' ? JSON.stringify(value) : value && typeof value === 'object' ? 'obj' : String(value)
  const gradient = { addColorStop: (...args: unknown[]) => { log.push('stop(' + args.map(fmt).join(',') + ')') } }
  const target: Record<string | symbol, unknown> = {}
  const ctx = new Proxy(target, {
    get(_, key) {
      if (key in target) return target[key]
      if (key === 'measureText') return (text: string) => ({ width: Array.from(text).length * 20 })
      return (...args: unknown[]) => {
        log.push(String(key) + '(' + args.map(fmt).join(',') + ')')
        if (key === 'createLinearGradient' || key === 'createRadialGradient') return gradient
      }
    },
    set(_, key, value) { target[key] = value; log.push(String(key) + '=' + fmt(value)); return true },
  })
  const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement
  return { canvas, log }
}
function hash(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return (h >>> 0).toString(16) + ':' + text.length
}

const ORIGINALS = ['classic', 'bubblegum-bloodbath', 'candy-pack', 'dead-signal', 'deadly-good']
const inputs: [string, Omit<CardInput, 'skin'>][] = [
  ['full', { body: 'gone 2 the mall bc my heart is in a million pieces', effect: 'tildes', icon: '🌙', handle: 'cyberthreed', nowPlaying: 'daydream.mp3', since: '11:42 PM', autoReply: true }],
  ['glitter', { body: 'out getting cute. back soon to ruin ur day', effect: 'glitter', icon: '✨', since: '9:00 PM' }],
  ['wavy', { body: 'the signal is getting closer', effect: 'wavy', icon: '💀' }],
]

describe('the five original brb skins draw exactly as before', () => {
  for (const skin of ORIGINALS) for (const format of ['story', 'square'] as CardFormat[]) it(`${skin} ${format}`, async () => {
    const out: Record<string, string> = {}
    for (const [name, input] of inputs) {
      const { canvas, log } = recordingCanvas()
      await renderCard(canvas, { ...input, skin }, format, {})
      out[name] = hash(log.join('\n'))
    }
    expect(out).toMatchSnapshot()
  })
})
