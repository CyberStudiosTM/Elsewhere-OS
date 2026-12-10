import { describe, expect, it } from 'vitest'
import design from '../../docs/away-message-maker/DESIGN.md?raw'
import sql from '../../supabase/17_brb.sql?raw'
import { BRB_STARTERS, MAX_AWAY_LENGTH } from '../brb/brbStarters'
import { BRB_SKINS, brbSkin, isSkinLocked } from '../brb/brbSkins'
import { alternateCase, applyTextEffect, isEffectLocked } from '../brb/brbEffects'
import { CARD_SIZES, cardFooter, cardMeta, cardTitle, renderCard, wrapLines } from '../brb/brbCard'
import { ARCHIVE_LINE, LOCKED_SKIN_LINE, SHARED_LINK_LINE, SIGNED_IN_LINES, SIGNED_OUT_LINES, afterSaveToast, bumpCardCount, maybeLater, momentToast, type PopupMemory } from '../brb/brbPopups'

describe('brb.exe starters', () => {
  it('has the six moods from DESIGN.md with six original lines each', () => {
    expect(BRB_STARTERS.map(group => group.mood)).toEqual(['emo', 'flirty', 'sleepy', 'chaotic', 'cryptic', 'horoscope'])
    for (const group of BRB_STARTERS) expect(group.lines).toHaveLength(6)
  })
  it('matches DESIGN.md word for word and fits an away message', () => {
    const lines = BRB_STARTERS.flatMap(group => group.lines)
    expect(new Set(lines).size).toBe(36)
    for (const line of lines) {
      expect(design).toContain(`"${line}"`)
      expect(line.length).toBeLessThanOrEqual(MAX_AWAY_LENGTH)
    }
  })
})

describe('brb.exe skins', () => {
  it('lists the five launch skins first, with only Classic and Bubblegum Bloodbath free', () => {
    expect(BRB_SKINS.slice(0, 5).map(skin => skin.name)).toEqual(['Classic', 'Bubblegum Bloodbath', 'Candy Pack', 'Dead Signal', 'Deadly Good'])
    expect(BRB_SKINS.filter(skin => skin.free).map(skin => skin.id)).toEqual(['classic', 'bubblegum-bloodbath'])
  })
  it('locks member skins only while signed out', () => {
    for (const skin of BRB_SKINS) {
      expect(isSkinLocked(skin, true)).toBe(false)
      expect(isSkinLocked(skin, false)).toBe(!skin.free)
    }
  })
  it('falls back to Classic for unknown skins and never uses Comic Sans or a bare cursive', () => {
    expect(brbSkin('nope').id).toBe('classic')
    for (const skin of BRB_SKINS) for (const font of [skin.message.font, skin.foot.font]) {
      expect(font).not.toMatch(/comic/i)
      expect(font).not.toMatch(/(^|,)\s*cursive\s*$/i)
    }
  })
  it('keeps Bubblegum Bloodbath tilted −2° like the mockup', () => {
    expect(brbSkin('bubblegum-bloodbath').tilt).toBe(-2)
    expect(brbSkin('classic').tilt).toBe(0)
  })
})

describe('brb.exe text effects', () => {
  it('wraps tildes and xXx once', () => {
    expect(applyTextEffect('sad girl hours', 'tildes')).toBe('~*sad girl hours*~')
    expect(applyTextEffect('~*sad girl hours*~', 'tildes')).toBe('~*sad girl hours*~')
    expect(applyTextEffect('dont txt me', 'xxx')).toBe('xXx dont txt me xXx')
    expect(applyTextEffect('xXx dont txt me xXx', 'xxx')).toBe('xXx dont txt me xXx')
  })
  it('alternates letters only, skipping spaces and symbols', () => {
    expect(alternateCase('brb, gone 2 mall')).toBe('bRb, GoNe 2 MaLl')
    expect(applyTextEffect('hey  there ', 'alternate')).toBe('hEy ThErE')
  })
  it('leaves the words alone for drawn effects and tidies whitespace', () => {
    expect(applyTextEffect('  brb\n soon ', 'glitter')).toBe('brb soon')
    expect(applyTextEffect('brb', 'wavy')).toBe('brb')
  })
  it('keeps glitter and wavy for members', () => {
    expect(isEffectLocked('glitter', false)).toBe(true)
    expect(isEffectLocked('wavy', false)).toBe(true)
    expect(isEffectLocked('tildes', false)).toBe(false)
    expect(isEffectLocked('glitter', true)).toBe(false)
  })
})

function fakeCanvas() {
  const calls: string[] = []
  const gradient = { addColorStop() {} }
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get(target, key) {
      if (key in target) return target[key]
      if (key === 'measureText') return (text: string) => ({ width: Array.from(text).length * 20 })
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => gradient
      return (...args: unknown[]) => { if (key === 'fillText') calls.push(String(args[0])) }
    },
    set(target, key, value) { target[key] = value; return true },
  })
  const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement
  return { canvas, calls }
}

describe('brb.exe card', () => {
  it('exports stories at 1080×1920 and squares at 1080×1080', async () => {
    expect(CARD_SIZES).toEqual({ story: { width: 1080, height: 1920 }, square: { width: 1080, height: 1080 } })
    for (const format of ['story', 'square'] as const) {
      const { canvas } = fakeCanvas()
      await renderCard(canvas, { body: 'brb', skin: 'classic', effect: 'none', icon: '🌙' }, format, {})
      expect([canvas.width, canvas.height]).toEqual([CARD_SIZES[format].width, CARD_SIZES[format].height])
    }
  })
  it('draws the title, message, meta, badge and footer from the mockup', async () => {
    const { canvas, calls } = fakeCanvas()
    await renderCard(canvas, { body: 'gone 2 the mall', skin: 'bubblegum-bloodbath', effect: 'tildes', icon: '🔪', handle: 'cyberthreed',
      nowPlaying: 'sugarsaw.mp3', since: '3:33 AM', autoReply: true }, 'story', {})
    for (const text of ['@cyberthreed is away', '~*gone 2 the mall*~', '♫ now playing: sugarsaw.mp3', 'away since 3:33 AM', '✦ auto-reply is on',
      '@cyberthreed on elsewhere ✦', 'made with brb.exe']) expect(calls).toContain(text)
  })
  it('uses the signed-out title and footer without an account and hides the badge when off', async () => {
    const { canvas, calls } = fakeCanvas()
    await renderCard(canvas, { body: 'brb', skin: 'classic', effect: 'none', icon: '🌙' }, 'square', {})
    expect(calls).toEqual(expect.arrayContaining(['someone is away', 'made on elsewhere ✦', 'brb.exe']))
    expect(calls).not.toContain('✦ auto-reply is on')
    expect(cardTitle(null)).toBe('someone is away')
    expect(cardFooter('me')).toEqual(['@me on elsewhere ✦', 'made with brb.exe'])
    expect(cardMeta({ nowPlaying: ' ', since: '11:42 PM' })).toEqual(['away since 11:42 PM'])
  })
  it('wraps long words instead of overflowing', () => {
    const measure = (text: string) => text.length * 10
    expect(wrapLines(measure, 'aaaa bbbb cccc', 90)).toEqual(['aaaa bbbb', 'cccc'])
    expect(wrapLines(measure, 'x'.repeat(25), 100)).toEqual(['x'.repeat(10), 'x'.repeat(10), 'x'.repeat(5)])
  })
})

describe('brb.exe popups', () => {
  const fresh: PopupMemory = { lastLine: null, silenced: false }
  it('rotates through every line without repeating the last one', () => {
    let memory = fresh
    const seen: string[] = []
    for (let i = 0; i < SIGNED_OUT_LINES.length * 2; i++) {
      const { toast, memory: next } = afterSaveToast(memory, false, 1)
      if (seen.length) expect(toast.line).not.toBe(seen.at(-1))
      seen.push(toast.line)
      memory = next
    }
    expect(new Set(seen)).toEqual(new Set(SIGNED_OUT_LINES.map(item => item.line)))
  })
  it('shows the archive line on the third card', () => {
    expect(afterSaveToast(fresh, false, 3).toast.line).toBe(ARCHIVE_LINE)
    expect(afterSaveToast(fresh, false, 4).toast.line).not.toBe(ARCHIVE_LINE)
  })
  it('gives signed-in people friend/skin lines, never sign-up lines', () => {
    for (let made = 1; made <= 6; made++) {
      const { toast } = afterSaveToast(fresh, true, made)
      expect(toast.action).not.toBe('signup')
      if (made !== 3) expect(SIGNED_IN_LINES.map(item => item.line)).toContain(toast.line)
    }
  })
  it('"maybe later" silences the other moments but never the after-save toast', () => {
    expect(momentToast(fresh, 'locked-skin')?.line).toBe(LOCKED_SKIN_LINE)
    expect(momentToast(fresh, 'shared-link')?.line).toBe(SHARED_LINK_LINE)
    const later = maybeLater(fresh)
    expect(momentToast(later, 'locked-skin')).toBeNull()
    expect(momentToast(later, 'shared-link')).toBeNull()
    expect(afterSaveToast(later, false, 1).toast.line).toBeTruthy()
  })
  it('counts cards and survives storage that throws', () => {
    const store = new Map<string, string>()
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } }
    expect([bumpCardCount(storage), bumpCardCount(storage), bumpCardCount(storage)]).toEqual([1, 2, 3])
    const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
    expect(bumpCardCount(broken)).toBe(0)
  })
})

describe('supabase/17_brb.sql', () => {
  it('adds the auto kind while keeping every existing kind', () => {
    expect(sql).toContain("check (kind = any (array['message', 'nudge', 'image', 'gif', 'auto']))")
  })
  it('only auto-replies to plain messages, at most every 30 minutes per pair', () => {
    expect(sql).toMatch(/when \(new\.kind = 'message'\)/)
    expect(sql).toMatch(/if new\.kind is distinct from 'message' then return new; end if;/)
    expect(sql).toContain("interval '30 minutes'")
    expect(sql).toContain("'Auto-response from @'")
  })
  it('is safe to run twice', () => {
    expect(sql).not.toMatch(/create table (?!if not exists)/i)
    expect(sql).not.toMatch(/create (function|index) (?!if not exists)/i)
    for (const policy of sql.matchAll(/create policy "([^"]+)"/g)) expect(sql).toContain(`drop policy if exists "${policy[1]}"`)
  })
})
