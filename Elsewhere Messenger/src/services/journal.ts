import { isTauri } from '@tauri-apps/api/core'
import { socialClient } from './socialClient'

export const journalWebUrl = (handle?: string, entry?: string) => {
  const params = new URLSearchParams({ journal: handle ?? '' })
  if (entry) params.set('entry', entry)
  return `https://elsewhereos.online/app/?${params}`
}

export function journalLocalHref(handle?: string, entry?: string) {
  const params = new URL(journalWebUrl(handle, entry)).searchParams
  const inApp = isTauri()
  if (import.meta.env.DEV && !inApp) params.set('web', '1')
  return (import.meta.env.DEV || inApp ? '' : import.meta.env.BASE_URL + 'community.html') + '?' + params
}

export type JournalDraft = { title: string; body: string; tags: string[]; image_url: string | null; image_alt: string }
export type JournalEntry = Omit<JournalDraft, 'body'> & {
  id: string; body?: string; excerpt?: string; published_at: string | null; updated_at: string
}
export type Journal = {
  status: 'ok'; handle: string; display_name: string; profile_published: boolean; entries: JournalEntry[]; has_more: boolean
} | { status: 'missing' | 'sign_in' | 'profile_required' }

async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const db = socialClient()
  if (!db) throw new Error('Elsewhere Accounts are unavailable in this build.')
  const { data, error } = await db.rpc(name, args)
  if (error) {
    if (error.code === 'PGRST202') throw new Error('Journals are coming soon.')
    throw new Error(error.message)
  }
  return data as T
}

export const readJournal = (handle: string | null, entry: string | null, before: string | null = null) =>
  call<Journal>('get_elsewhere_journal', { p_handle: handle, p_entry: entry, p_before: before })

export const saveJournalEntry = (id: string, draft: JournalDraft, publish: boolean) =>
  call<string>('save_elsewhere_journal_entry', {
    p_entry: id, p_title: draft.title, p_body: draft.body, p_tags: draft.tags,
    p_image_url: draft.image_url, p_image_alt: draft.image_alt, p_publish: publish,
  })

export const unpublishJournalEntry = (id: string) => call<void>('unpublish_elsewhere_journal_entry', { p_entry: id })

export function journalImageUrl(value: string | null): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
  } catch { return null }
}
