import { DESIGN_WIDTH, normalizePagePackage, slugify, type DesignPage, type ProfileDoc } from './profileRender'
import { dataUrlBlob } from '../services/profileMedia'

// Import page: adds a page file (.epage) to a profile draft as a NEW page (one full-width code block),
// uploading its pictures to profile storage first. Other pages are never touched.

const newId = () => Math.random().toString(36).slice(2, 10)

export async function importPageFile(doc: ProfileDoc, file: File, upload: ((blob: Blob) => Promise<string>) | undefined,
  progress: (text: string) => void = () => {}): Promise<{ doc: ProfileDoc; slug: string; name: string }> {
  let raw: unknown
  try { raw = JSON.parse(await file.text()) } catch { throw new Error('That file isn’t a readable page file.') }
  const pkg = normalizePagePackage(raw)
  if (!pkg) throw new Error('That isn’t an Elsewhere page file (.epage).')
  const root = doc.design
  if (root.pages.length >= 12) throw new Error('Profiles can have up to 13 pages. Delete one first.')
  if (doc.assets.length + pkg.pictures.length > 80) throw new Error(`This page has ${pkg.pictures.length} pictures and your project would go over 80. Remove some unused pictures first.`)
  if (pkg.pictures.length && !upload) throw new Error('Sign in to Elsewhere to import pages with pictures.')
  const taken = new Set(doc.assets.map(a => a.id))
  const added: ProfileDoc['assets'] = []
  let { html, css, js } = pkg.code
  for (const [i, pic] of pkg.pictures.entries()) {
    progress(`Uploading pictures ${i + 1} of ${pkg.pictures.length}…`)
    const src = await upload!(dataUrlBlob(pic.data))
    let id = pic.id
    while (taken.has(id)) id = newId()
    taken.add(id)
    if (id !== pic.id) {
      const re = new RegExp('asset:' + pic.id + '(?![a-z0-9])', 'g')
      html = html.replace(re, 'asset:' + id); css = css.replace(re, 'asset:' + id); js = js.replace(re, 'asset:' + id)
    }
    added.push({ id, name: pic.name, src, w: pic.w, h: pic.h, folder: pkg.name.slice(0, 30), tags: ['imported'], fav: false, origin: 'page file' })
  }
  const slugs = new Set(['home', ...root.pages.map(x => x.slug)])
  let slug = slugify(pkg.name)
  while (slugs.has(slug)) slug = slug.slice(0, 26) + '-' + Math.floor(Math.random() * 90 + 10)
  const page: DesignPage = { id: newId(), name: pkg.name, slug, hidden: false, height: pkg.height,
    elements: [{ id: newId(), kind: 'code', x: 0, y: 0, w: DESIGN_WIDTH, h: pkg.height, z: 1, code: { html, css, js }, style: {} }] }
  return { slug, name: pkg.name, doc: { ...doc, assets: [...doc.assets, ...added], design: { ...root, on: true, pages: [...root.pages, page] } } }
}

/** Opens the file picker for a page file. Resolves with the file, or null if they cancel. */
export function pickPageFile(): Promise<File | null> {
  return new Promise(resolve => {
    const input = document.createElement('input')
    input.type = 'file'; input.accept = '.epage,application/json'
    input.onchange = () => resolve(input.files?.[0] || null)
    input.addEventListener('cancel', () => resolve(null))
    input.click()
  })
}
