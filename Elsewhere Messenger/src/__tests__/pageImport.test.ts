import { describe, expect, it } from 'vitest'
import { normalizePagePackage, pageLinkSlug, usesDesign, withAssetLinks, PAGE_PICTURE_LIMIT } from '../profiles/profileRender'
import { dataUrlBlob } from '../services/profileMedia'

const PIC = 'data:image/png;base64,iVBORw0KGgo='
const page = (extra: Record<string, unknown> = {}) => ({ format: 'elsewhere-page', name: 'Bubblegum', height: 1220, code: { html: '<img src="asset:abcd1234">', css: '.x{background:url(asset:abcd1234)}', js: '' }, pictures: [{ id: 'abcd1234', name: 'front', data: PIC, w: 10, h: 10 }], ...extra })

describe('page files (.epage)', () => {
  it('reads a valid page file', () => {
    const p = normalizePagePackage(page())!
    expect(p.name).toBe('Bubblegum')
    expect(p.height).toBe(1220)
    expect(p.pictures).toHaveLength(1)
  })
  it('rejects things that are not page files', () => {
    expect(normalizePagePackage({ format: 'elsewhere-layout' })).toBeNull()
    expect(normalizePagePackage(null)).toBeNull()
    expect(normalizePagePackage(page({ code: { html: '', css: '', js: '' } }))).toBeNull()
  })
  it('drops pictures that are not real image data or have bad ids', () => {
    const p = normalizePagePackage(page({ pictures: [
      { id: 'abcd1234', data: 'javascript:alert(1)' },
      { id: 'BAD ID!', data: PIC },
      { id: 'efgh5678', data: 'data:image/svg+xml;base64,PHN2Zz4=' },
      { id: 'ijkl9012', data: PIC },
      { id: 'ijkl9012', data: PIC },
    ] }))!
    expect(p.pictures.map(x => x.id)).toEqual(['ijkl9012'])
  })
  it('limits pictures and clamps the height', () => {
    const many = Array.from({ length: PAGE_PICTURE_LIMIT + 10 }, (_, i) => ({ id: 'pic' + String(i).padStart(4, '0'), data: PIC }))
    const p = normalizePagePackage(page({ pictures: many, height: 999999 }))!
    expect(p.pictures).toHaveLength(PAGE_PICTURE_LIMIT)
    expect(p.height).toBe(12000)
  })
})

describe('code blocks with project pictures', () => {
  it('swaps asset:<id> for the picture link in html, css and js', () => {
    const doc = { assets: [{ id: 'abcd1234', name: 'x', src: 'https://example.supabase.co/storage/v1/object/public/elsewhere-profile-media/u/a.webp', w: 1, h: 1, folder: '', tags: [], fav: false, origin: '' }] }
    const out = withAssetLinks({ html: '<img src="asset:abcd1234">', css: 'a{background:url(asset:abcd1234)}', js: 'const s="asset:abcd1234"' }, doc)
    expect(out.html).toContain('https://example.supabase.co/')
    expect(out.css).toContain('url(https://')
    expect(out.js).toContain('"https://')
  })
  it('leaves unknown asset ids alone', () => {
    const out = withAssetLinks({ html: 'asset:zzzz9999', css: '', js: '' }, { assets: [{ id: 'abcd1234', name: 'x', src: 'https://a/b.png', w: 1, h: 1, folder: '', tags: [], fav: false, origin: '' }] })
    expect(out.html).toBe('asset:zzzz9999')
  })
})

describe('page: links from code blocks', () => {
  const frame = {}
  it('accepts a page request only from the block itself', () => {
    expect(pageLinkSlug({ source: frame, data: { type: 'elsewhere-open-page', slug: 'Shrine' } }, frame)).toBe('shrine')
    expect(pageLinkSlug({ source: {}, data: { type: 'elsewhere-open-page', slug: 'shrine' } }, frame)).toBeNull()
  })
  it('rejects odd page names and other messages', () => {
    expect(pageLinkSlug({ source: frame, data: { type: 'elsewhere-open-page', slug: '../../evil' } }, frame)).toBeNull()
    expect(pageLinkSlug({ source: frame, data: { type: 'other', slug: 'home' } }, frame)).toBeNull()
    expect(pageLinkSlug({ source: frame, data: { type: 'elsewhere-open-page', slug: 'home' } }, frame)).toBe('home')
  })
})

describe('page file pictures', () => {
  it('turns stored image data back into an upload', () => {
    const b = dataUrlBlob(PIC)
    expect(b.type).toBe('image/png')
    expect(b.size).toBeGreaterThan(0)
  })
  it('refuses anything that is not image data', () => {
    expect(() => dataUrlBlob('data:text/html;base64,PGI+')).toThrow()
  })
})

describe('when the Visual Designer draws a profile', () => {
  const base = { on: true, height: 900, homeName: 'Home', adapt: 'reflow' as const }
  const code = { id: 'c1', kind: 'code' as const, x: 0, y: 0, w: 960, h: 900, z: 1, style: {}, code: { html: 'hi', css: '', js: '' } }
  it('uses it when only an imported page has something on it', () => {
    expect(usesDesign({ design: { ...base, elements: [], pages: [{ id: 'p', name: 'cover', slug: 'cover', hidden: false, height: 1240, elements: [code] }] } })).toBe(true)
  })
  it('does not when everything is empty, hidden or switched off', () => {
    expect(usesDesign({ design: { ...base, elements: [], pages: [] } })).toBe(false)
    expect(usesDesign({ design: { ...base, elements: [], pages: [{ id: 'p', name: 'cover', slug: 'cover', hidden: true, height: 1240, elements: [code] }] } })).toBe(false)
    expect(usesDesign({ design: { ...base, on: false, elements: [code], pages: [] } })).toBe(false)
  })
})
