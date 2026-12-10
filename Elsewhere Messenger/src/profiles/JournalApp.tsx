import { useEffect, useState } from 'react'
import { useSocialAccount } from '../services/socialClient'
import { journalImageUrl, journalLocalHref as appLink, journalWebUrl, readJournal, saveJournalEntry, unpublishJournalEntry, type Journal, type JournalEntry } from '../services/journal'
import OnlineShell from './OnlineShell'
import { messengerHref, postHref, profileHref as profileLink, social } from '../social/socialApi'

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const HANDLE = /^[a-z0-9_.]{3,30}$/
const emptyDraft = { title: '', body: '', tags: '', image: '', alt: '' }
const formatDate = (date: string) => new Date(date).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })

export default function JournalApp() {
  const params = new URLSearchParams(location.search)
  const handle = params.get('journal')?.trim().toLowerCase() || null
  const entryId = params.get('entry')
  const valid = (!handle || HANDLE.test(handle)) && (!entryId || UUID.test(entryId))
  const account = useSocialAccount()
  const [journal, setJournal] = useState<Journal | null>(null)
  const [error, setError] = useState('')
  const [loadingMore, setLoadingMore] = useState(false)
  const [generation, setGeneration] = useState(0)
  const [journalAccount, setJournalAccount] = useState<string | null | undefined>(undefined)
  const [linkCopied, setLinkCopied] = useState(false)
  const [shared, setShared] = useState<string | null>(null)

  useEffect(() => {
    if (account === undefined || !valid) return
    let current = true
    setError('')
    void readJournal(handle, entryId).then(
      result => { if (current) { setJournalAccount(account); setJournal(result) } },
      cause => { if (current) setError(cause.message) },
    )
    return () => { current = false }
  }, [account, entryId, generation, handle, valid])

  async function older() {
    if (journal?.status !== 'ok' || loadingMore) return
    const start = journal
    const last = start.entries.at(-1)
    if (!last) return
    setLoadingMore(true)
    setError('')
    try {
      const result = await readJournal(handle, null, last.id)
      if (result.status !== 'ok') throw new Error('The journal changed. Reload to see the latest entries.')
      setJournal(current => current !== start ? current : {
        ...start,
        entries: [...new Map([...start.entries, ...result.entries].map(entry => [entry.id, entry])).values()],
        has_more: result.has_more,
      })
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Older entries are unavailable.') }
    finally { setLoadingMore(false) }
  }

  const activeJournal = account === journalAccount ? journal : null
  const details = activeJournal?.status === 'ok' ? activeJournal : null
  const entry = entryId ? details?.entries[0] : undefined

  return <OnlineShell section="journal" title={details ? `${details.display_name}’s Journal` : 'Elsewhere Journal'}
    subtitle={details ? `@${details.handle}` : 'Write entries, keep drafts, and share from your Elsewhere profile.'}>
    {details && <p className="ew-online-actions"><a href={profileLink(details.handle)}>View profile</a></p>}
    {error && <p className="ew-online-note" role="alert">{error}</p>}
    {(!valid || activeJournal?.status === 'missing') && <p className="ew-online-note">This journal entry or profile is unavailable.</p>}
    {activeJournal?.status === 'sign_in' && <div className="ew-online-signin"><p>Sign in to write in your journal.</p><a className="ew-online-primary" href={messengerHref}>Sign in</a></div>}
    {activeJournal?.status === 'profile_required' && <p className="ew-online-note">Set up your profile in Messenger to start your journal.</p>}
    {valid && !activeJournal && !error && <p className="ew-online-note" role="status">Opening journal…</p>}
    {details && (!handle ? <>
      <p className="ew-online-note">Published entries follow your profile’s visibility.</p>
      {!details.profile_published && <p className="ew-online-note">You can save drafts here. Publish your profile before sharing entries.</p>}
      {entry?.published_at && details.profile_published && <p className="ew-online-note">
        <a href={appLink(details.handle, entry.id)}>View published entry</a>
      </p>}
      <div className="ew-online-grid"><JournalEditor key={`${account}:${entry?.id ?? 'new'}`} entry={entry}
        profilePublished={details.profile_published} onChange={() => setGeneration(value => value + 1)} />
      <section className="ew-online-card">
        <h2>{entry ? 'Your other entries' : 'Your entries'}</h2>
        {entry ? <a href={appLink()}>Back to all entries</a> : <JournalList entries={details.entries} />}
        {!entry && details.has_more && <button type="button" onClick={() => void older()} disabled={loadingMore}>Older entries</button>}
      </section></div>
    </> : entry ? <article className="ew-online-card">
      <a href={appLink(handle)}>Back to journal</a>
      <h2>{entry.title}</h2>
      {entry.published_at && <time dateTime={entry.published_at}>{formatDate(entry.published_at)}</time>}
      <JournalImage src={entry.image_url} alt={entry.image_alt} />
      <p className="ew-online-body">{entry.body}</p>
      <Tags tags={entry.tags} />
      <button type="button" onClick={async () => {
        try {
          await navigator.clipboard.writeText(journalWebUrl(handle, entry.id))
          setLinkCopied(true)
        } catch { setError('Copy the entry link from your address bar.') }
      }}>{linkCopied ? 'Link copied' : 'Copy entry link'}</button>
      {account && (shared ? <a href={postHref(shared)}>Shared to your feed ✦ view post</a>
        : <button type="button" onClick={async () => {
          const note = window.prompt('Add a note to share with it (optional):', '')
          if (note === null) return
          try { setShared(await social.share(note, { journal: entry.id })) } catch (cause) { setError(cause instanceof Error ? cause.message : 'Please try again.') }
        }}>♻ Reblog to my feed</button>)}
    </article> : <section className="ew-online-card">
      <h2>Archive</h2>
      <JournalList entries={details.entries} handle={handle} />
      {details.has_more && <button type="button" onClick={() => void older()} disabled={loadingMore}>Older entries</button>}
    </section>)}
  </OnlineShell>
}

function JournalList({ entries, handle }: { entries: JournalEntry[]; handle?: string }) {
  if (!entries.length) return <p>{handle ? 'No published entries yet.' : 'Your drafts and published entries will appear here.'}</p>
  return <ul className="ew-online-list">{entries.map(entry => <li key={entry.id}>
    <h3><a href={appLink(handle, entry.id)}>{entry.title}</a></h3>
    <small>{entry.published_at ? `Published ${formatDate(entry.published_at)}` : 'Draft'}</small>
    {entry.excerpt && <p>{entry.excerpt}</p>}
    <Tags tags={entry.tags} />
  </li>)}</ul>
}

function Tags({ tags }: { tags: string[] }) {
  return tags.length ? <ul className="ew-online-tags" aria-label="Tags">{tags.map(tag => <li key={tag}>{tag}</li>)}</ul> : null
}

function JournalImage({ src, alt }: { src: string | null; alt: string }) {
  const url = journalImageUrl(src)
  return url ? <img className="ew-online-image" src={url} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" /> : null
}

function JournalEditor({ entry, profilePublished, onChange }: {
  entry?: JournalEntry; profilePublished: boolean; onChange: () => void
}) {
  const [draft, setDraft] = useState(entry ? {
    title: entry.title, body: entry.body ?? '', tags: entry.tags.join(', '), image: entry.image_url ?? '', alt: entry.image_alt,
  } : emptyDraft)
  const [id] = useState(() => entry?.id ?? crypto.randomUUID())
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const update = (key: keyof typeof emptyDraft, value: string) => setDraft(current => ({ ...current, [key]: value }))

  async function save(publish: boolean) {
    if (pending) return
    const tags = draft.tags.split(',').map(tag => tag.trim().toLowerCase()).filter(Boolean)
    const imageUrl = journalImageUrl(draft.image.trim())
    if (!draft.title.trim() || (publish && !draft.body.trim())) { setMessage(publish ? 'Add a title and write your entry before publishing.' : 'Add a title to save this draft.'); return }
    if (tags.length > 8 || tags.some(tag => tag.length > 24)) { setMessage('Use up to eight tags, 24 characters each.'); return }
    if (draft.image.trim() && (!imageUrl || imageUrl.length > 2048)) { setMessage('Enter a valid HTTPS image link.'); return }
    setPending(true)
    setMessage('')
    try {
      await saveJournalEntry(id, { title: draft.title, body: draft.body, tags, image_url: imageUrl, image_alt: draft.alt }, publish)
      if (!entry) location.replace(appLink(undefined, id))
      else { setMessage(publish ? 'Entry published.' : 'Draft saved.'); onChange() }
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : 'The entry could not be saved.') }
    finally { setPending(false) }
  }

  return <section className="ew-online-card">
    <h2>{entry ? 'Edit entry' : 'New entry'}</h2>
    <form onSubmit={event => { event.preventDefault(); void save(false) }}>
      <fieldset disabled={pending}>
        <label>Title<input value={draft.title} onChange={event => update('title', event.target.value)} required maxLength={120} /></label>
        <label>Entry<textarea value={draft.body} onChange={event => update('body', event.target.value)} rows={10} maxLength={12000} /></label>
        <label>Tags <small>Separate with commas</small><input value={draft.tags} onChange={event => update('tags', event.target.value)} maxLength={200} /></label>
        <label>Image URL <small>Optional</small><input type="url" value={draft.image} onChange={event => update('image', event.target.value)} maxLength={2048} /></label>
        {draft.image && <label>Image description<input value={draft.alt} onChange={event => update('alt', event.target.value)} maxLength={180} /></label>}
        {entry?.published_at && <p>Saving a draft keeps the current published entry visible.</p>}
        <div className="ew-online-actions">
          <button type="submit">Save draft</button>
          <button type="button" className="ew-online-primary" onClick={() => void save(true)} disabled={!profilePublished}>{entry?.published_at ? 'Publish changes' : 'Publish'}</button>
          {entry?.published_at && <button type="button" onClick={async () => {
            if (!window.confirm('Take this entry offline? Your draft will be kept.')) return
            setPending(true)
            try { await unpublishJournalEntry(entry.id); setMessage('Entry taken offline. Draft kept.'); onChange() }
            catch (cause) { setMessage(cause instanceof Error ? cause.message : 'The entry could not be unpublished.') }
            finally { setPending(false) }
          }}>Unpublish</button>}
        </div>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  </section>
}
