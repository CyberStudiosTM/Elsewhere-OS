import { describe, expect, it } from 'vitest'
import css from '../profiles/profileRender.css?raw'
import { blankDoc, LOOKS, normalizeDoc, usesLook } from '../profiles/profileRender'
import { applyStarterLook, STARTER_LOOKS } from '../profiles/starterLooks'

const thumbs = import.meta.glob('../../public/starters/*.webp', { query: '?url', import: 'default', eager: true })

describe('starter looks', () => {
  it('every gallery look is a known look with its own styling and thumbnail', () => {
    expect(STARTER_LOOKS.map(l => l.id)).toEqual([...LOOKS])
    for (const look of STARTER_LOOKS) {
      expect(look.theme.look).toBe(look.id)
      expect(css).toContain(`.ep-look-${look.id}`)
      expect(Object.keys(thumbs).some(path => path.endsWith(`/${look.id}.webp`))).toBe(true)
    }
  })
  it('a saved look survives normalizing, and an unknown one is dropped', () => {
    const doc = normalizeDoc({ ...blankDoc('classic'), theme: { ...STARTER_LOOKS[1].theme } })
    expect(doc.theme.look).toBe('y2k-ransom')
    expect(usesLook(doc)).toBe(true)
    const bad = normalizeDoc({ ...blankDoc('classic'), theme: { ...STARTER_LOOKS[1].theme, look: 'evil<script>' } })
    expect(bad.theme.look).toBeUndefined()
    expect(usesLook(bad)).toBe(false)
  })
  it('applying a look keeps everything the person wrote', () => {
    const mine = { ...blankDoc('original'), about: 'hi it me', mood: 'sleepy', avatar: 'https://example.com/me.png' }
    const next = applyStarterLook(mine, STARTER_LOOKS[4])
    expect(next.about).toBe('hi it me')
    expect(next.mood).toBe('sleepy')
    expect(next.avatar).toBe('https://example.com/me.png')
    expect(next.layout).toBe(STARTER_LOOKS[4].layout)
    expect(next.theme.look).toBe('dead-signal')
  })
  it('looks never use Comic Sans', () => {
    expect(css.slice(css.indexOf('Starter looks'))).not.toMatch(/comic sans/i)
  })
})
