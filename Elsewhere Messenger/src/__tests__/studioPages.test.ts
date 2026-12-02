import { describe, expect, it } from 'vitest'
import { normalizeDoc, usesDesign, withStudioPages, type ProfileData } from '../profiles/profileRender'
import { STUDIO_PAGES } from '../profiles/studioPages'

const profile = (handle: string, doc: unknown = {}): ProfileData => ({ status: 'ok', handle, doc: doc as ProfileData['doc'], published: true })

describe('hardcoded studio pages', () => {
  it('leaves every other profile alone', () => {
    const data = profile('someone')
    expect(withStudioPages(data)).toBe(data)
  })
  it('makes Cover the home page of @cyberthreed and adds the other pages', () => {
    const doc = normalizeDoc(withStudioPages(profile('CyberThreeD')).doc)
    expect(usesDesign(doc)).toBe(true)
    expect(doc.design.homeName).toBe('cover')
    expect(doc.design.adapt).toBe('scale')
    expect(doc.design.elements.some(e => e.kind === 'code')).toBe(true)
    expect(doc.design.pages.map(p => p.slug)).toEqual(expect.arrayContaining(['bubblegum', 'transmit', 'shrine']))
  })
  it('darkens the background behind Issue One only', () => {
    expect(normalizeDoc(withStudioPages(profile('cyberthreed'), 'issue-one').doc).theme.pattern).toBe('halftone')
    expect(normalizeDoc(withStudioPages(profile('cyberthreed'), 'transmit').doc).theme.pattern).toBe('phosphor')
    expect(withStudioPages(profile('cyberthreed'), 'bubblegum').studioSkin).toBe('pink')
    expect(withStudioPages(profile('cyberthreed'), 'my-home').studioSkin).toBeUndefined()
  })
  it('points every picture at the website copy', () => {
    const doc = normalizeDoc(withStudioPages(profile('cyberthreed')).doc)
    const ids = new Set(STUDIO_PAGES.flatMap(p => p.pictures.map(x => x.id)))
    const studio = doc.assets.filter(a => ids.has(a.id))
    expect(studio).toHaveLength(ids.size)
    for (const a of studio) expect(a.src).toMatch(/^https:\/\/cyberthreed\.github\.io\/CyberStudios\/elsewhere\/studio-pages\//)
  })
  it('keeps an existing home page as its own page', () => {
    const base = normalizeDoc({})
    const mine = { ...base, design: { ...base.design, on: true, homeName: 'Home', elements: [{ id: 'a', kind: 'text', x: 0, y: 0, w: 100, h: 40, z: 1, text: 'hi', style: {} }] } }
    const doc = normalizeDoc(withStudioPages(profile('cyberthreed', mine)).doc)
    const moved = doc.design.pages.find(p => p.name === 'Home')
    expect(moved?.elements.some(e => e.text === 'hi')).toBe(true)
  })
})
