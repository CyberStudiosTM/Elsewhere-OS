import { cloud } from './connectedClient'

// "Remember" for social connections on Elsewhere Web. The desktop app keeps these in the OS credential
// vault; a browser has no vault, so a remembered connection lives in this browser's storage, scoped to
// the signed-in Elsewhere account. Signing out of Elsewhere on this browser (forgetWebCredentials) clears them.
export type WebCredentialName = 'discord-account' | 'discord-bot' | 'instagram'
const PREFIX = 'elsewhere.web.connection.'

async function scope(name: WebCredentialName) {
  const id = (await cloud?.auth.getSession())?.data.session?.user.id
  if (!id) throw new Error('Sign in to your Elsewhere account first.')
  return PREFIX + name + '.' + id
}

export async function readWebCredential<T>(name: WebCredentialName): Promise<T | null> {
  try {
    const raw = localStorage.getItem(await scope(name))
    return raw ? JSON.parse(raw) as T : null
  } catch { return null }
}
export async function saveWebCredential(name: WebCredentialName, value: unknown) {
  localStorage.setItem(await scope(name), JSON.stringify(value))
}
export async function forgetWebCredential(name: WebCredentialName) {
  try { localStorage.removeItem(await scope(name)) } catch { /* nothing saved */ }
}
/** Removes every remembered connection in this browser (all accounts). */
export function forgetWebCredentials(storage: Storage = localStorage) {
  try {
    for (const key of Object.keys(storage)) if (key.startsWith(PREFIX)) storage.removeItem(key)
  } catch { /* storage blocked */ }
}
