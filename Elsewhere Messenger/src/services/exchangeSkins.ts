import { loadSkinPackage, type LoadResult } from '../skinmapper/packageLoader'
import { listSkinProjects, projectFromPackage, saveSkinProject } from '../skinmapper/skinProject'
import { setCustomSkin } from './customSkin'
import { saveResource, withdrawResource, type Resource } from './exchange'
import { profilesClient, profilesUserId } from './profiles'

// Creative Exchange · skin files (supabase/18_exchange_files.sql).
// An .eskin is a zip (theme + pictures), so it uploads to the private 'elsewhere-exchange' bucket at
// <my id>/<random id>.eskin and the listing keeps only { file, bytes, sha256 }. The server only lets someone
// download a file when they may see a listing that uses it, so private skins stay private.

export const EXCHANGE_BUCKET = 'elsewhere-exchange'
export const SKIN_FILE_MAX_BYTES = 5 * 1024 * 1024
export type SkinFilePackage = { format: 'elsewhere-skin-file'; file: string; bytes: number; sha256: string }
export type SkinShare = {
  title: string; description: string; tags: string[]; license: string; remix: boolean
  visibility: string; version: string; changelog: string; parent?: string | null
}
export type ReadSkin = { bytes: Uint8Array; name: string; description: string; preview: string }

export const isSkinFilePackage = (value: unknown): value is SkinFilePackage => {
  const pkg = value as Partial<SkinFilePackage> | null
  return !!pkg && pkg.format === 'elsewhere-skin-file' && typeof pkg.file === 'string' && typeof pkg.sha256 === 'string'
}

async function sha256(bytes: Uint8Array) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource))
  return [...digest].map(b => b.toString(16).padStart(2, '0')).join('')
}

const firstProblem = (result: LoadResult) =>
  result.ok ? '' : result.findings.find(f => f.severity === 'error')?.message || 'The package didn’t pass the install check.'

/** A small preview picture (as a data: URL) made from the skin's own cover, or '' if it can't be made small enough. */
async function smallPreview(bytes: Uint8Array, type: string): Promise<string> {
  try {
    const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type }))
    const scale = Math.min(1, 480 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    for (const [format, quality] of [['image/webp', 0.86], ['image/jpeg', 0.75], ['image/jpeg', 0.55]] as const) {
      const url = canvas.toDataURL(format, quality)
      if (url.startsWith('data:' + format) && url.length < 400000) return url
    }
  } catch { /* no preview is fine */ }
  return ''
}

/** Checks an .eskin exactly like installing it would, and reads its name, description and a small preview. */
export async function readSkinFile(bytes: Uint8Array): Promise<ReadSkin> {
  if (bytes.length > SKIN_FILE_MAX_BYTES) throw new Error('Skins can be up to 5 MB to share. Use fewer or smaller pictures.')
  const check = loadSkinPackage(bytes)
  if (!check.ok) throw new Error('That isn’t a working .eskin file: ' + firstProblem(check))
  const { manifest, images } = check.skin
  const cover = images.get(manifest.preview)
  return { bytes, name: manifest.name, description: manifest.description || '', preview: cover ? await smallPreview(cover.bytes, cover.type) : '' }
}

/** Uploads the skin file, then publishes (or saves privately) its listing. Returns the listing id. */
export async function shareSkin(skin: ReadSkin, share: SkinShare): Promise<string> {
  const me = await profilesUserId()
  if (!me) throw new Error('Sign in to Elsewhere first.')
  if (!share.title.trim()) throw new Error('Give it a title.')
  const store = profilesClient().storage.from(EXCHANGE_BUCKET)
  const path = `${me}/${crypto.randomUUID()}.eskin`
  const { error } = await store.upload(path, new Blob([skin.bytes as BlobPart], { type: 'application/zip' }), { contentType: 'application/zip', upsert: false })
  if (error) {
    if (/bucket not found/i.test(error.message)) throw new Error('Skin sharing isn’t switched on yet (run supabase/18_exchange_files.sql).')
    if (/row-level security|policy/i.test(error.message)) throw new Error('You’ve reached the limit of 50 shared skins. Withdraw an old one first.')
    if (/size|too large|exceeded/i.test(error.message)) throw new Error('Skins can be up to 5 MB to share.')
    throw new Error('The skin couldn’t be uploaded. Check your connection and try again.')
  }
  const pkg: SkinFilePackage = { format: 'elsewhere-skin-file', file: path, bytes: skin.bytes.length, sha256: await sha256(skin.bytes) }
  try {
    return await saveResource({ kind: 'skin', ...share, package: pkg, preview: skin.preview, parent: share.parent || null })
  } catch (cause) {
    await store.remove([path]).catch(() => {})
    throw cause
  }
}

/** Downloads a shared skin and checks it's exactly the file that was shared. */
export async function downloadSkin(resource: Resource): Promise<Uint8Array> {
  if (!isSkinFilePackage(resource.package)) throw new Error('This skin was shared in an older format and can’t be installed.')
  const { data, error } = await profilesClient().storage.from(EXCHANGE_BUCKET).download(resource.package.file)
  if (error || !data) throw new Error('The skin file couldn’t be downloaded. Check your connection and try again.')
  const bytes = new Uint8Array(await data.arrayBuffer())
  if (await sha256(bytes) !== resource.package.sha256) throw new Error('The skin file didn’t match what was shared, so it wasn’t installed.')
  return bytes
}

/** Installs a shared skin into Tools → Skins → From the Exchange and puts it on. Installing again updates it. */
export async function wearExchangeSkin(resource: Resource): Promise<void> {
  const check = loadSkinPackage(await downloadSkin(resource))
  if (!check.ok) throw new Error('That skin didn’t pass the install check: ' + firstProblem(check))
  const existing = (await listSkinProjects()).find(project => project.origin?.exchangeId === resource.id)
  const project = {
    ...projectFromPackage(check),
    ...(existing ? { id: existing.id, createdAt: existing.createdAt } : {}),
    name: resource.title.slice(0, 60),
    origin: { exchangeId: resource.id, creator: resource.creator.handle, version: resource.version },
  }
  await saveSkinProject(project)
  setCustomSkin(project.id)
}

/** Withdraws my listing and deletes its skin file. */
export async function withdrawSkin(resource: Resource): Promise<void> {
  await withdrawResource(resource.id)
  if (isSkinFilePackage(resource.package)) await profilesClient().storage.from(EXCHANGE_BUCKET).remove([resource.package.file]).catch(() => {})
}
