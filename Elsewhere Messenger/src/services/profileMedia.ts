import { profilesClient, profilesUserId } from './profiles'

// Elsewhere Profiles · picture storage (supabase/16_profile_media.sql).
// Pictures upload to a public bucket at <my id>/<random id>.<ext>; the profile keeps only the link, so
// photo-heavy pages no longer count against the profile's size limit.

export const PROFILE_MEDIA_BUCKET = 'elsewhere-profile-media'
export const PROFILE_MEDIA_MAX_BYTES = 3 * 1024 * 1024
const EXTENSIONS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }

/** Uploads one picture to my profile storage and returns its public link. */
export async function uploadProfilePicture(blob: Blob): Promise<string> {
  const extension = EXTENSIONS[blob.type]
  if (!extension) throw new Error('Pictures must be PNG, JPEG, GIF or WebP.')
  if (blob.size > PROFILE_MEDIA_MAX_BYTES) throw new Error('Each picture can be up to 3 MB.')
  const me = await profilesUserId()
  if (!me) throw new Error('Sign in to Elsewhere first.')
  const store = profilesClient().storage.from(PROFILE_MEDIA_BUCKET)
  const path = `${me}/${crypto.randomUUID()}.${extension}`
  const { error } = await store.upload(path, blob, { contentType: blob.type, upsert: false })
  if (error) {
    if (/bucket not found/i.test(error.message)) throw new Error('Profile picture storage isn’t switched on yet (run supabase/16_profile_media.sql).')
    if (/row-level security|policy/i.test(error.message)) throw new Error('You’ve reached the limit of 300 profile pictures. Delete some unused ones first.')
    throw new Error('A picture couldn’t be uploaded. Check your connection and try again.')
  }
  return store.getPublicUrl(path).data.publicUrl
}

/** Turns a data: URL (as stored in page files) back into an upload-ready Blob. */
export function dataUrlBlob(dataUrl: string): Blob {
  const m = /^data:(image\/(?:png|jpeg|gif|webp));base64,([a-z0-9+/=]+)$/i.exec(dataUrl)
  if (!m) throw new Error('A picture in this page file is damaged.')
  const bytes = atob(m[2])
  const out = new Uint8Array(bytes.length)
  for (let i = 0; i < bytes.length; i++) out[i] = bytes.charCodeAt(i)
  return new Blob([out], { type: m[1].toLowerCase() })
}
