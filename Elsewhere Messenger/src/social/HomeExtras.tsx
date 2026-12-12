import { useCallback, useEffect, useState, type FormEvent } from 'react'
import Avatar from './Avatar'
import { Win } from './SocialShell'
import { useSocial } from './socialContext'
import { editProfileHref, errorText, onlineHref, profileHref, social, type HomeExtras, type Me, type Ring, type RingNav } from './socialApi'

// Everything the old separate "Elsewhere Home" hub had now lives on the Home feed: friends' bulletins in the feed,
// "my page", saved profiles and webrings in the right rail, and Discover in the left menu.

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

let cached: HomeExtras | null = null
const listeners = new Set<(h: HomeExtras | null) => void>()
let inflight: Promise<void> | null = null
/** The Home extras, loaded once and shared by the rail boxes and the feed. Missing (older database) = null. */
export function useHomeExtras() {
  const [home, setHome] = useState<HomeExtras | null>(cached)
  const reload = useCallback(() => {
    inflight ??= social.home().then(h => { cached = h }, () => { cached = null }).finally(() => { inflight = null; listeners.forEach(f => f(cached)) })
    return inflight
  }, [])
  useEffect(() => {
    listeners.add(setHome)
    if (!cached) void reload()
    return () => { listeners.delete(setHome) }
  }, [reload])
  return { home, reload }
}

/** Friends' bulletins (surveys, "sign my guestbook" posts) at the top of the Friends feed, like old bulletin boards. */
export function BulletinStack() {
  const { home } = useHomeExtras()
  const [open, setOpen] = useState(false)
  const recent = home?.bulletins.filter(b => Date.now() - new Date(b.created_at).getTime() < 3 * 24 * 3600 * 1000) ?? []
  if (!recent.length) return null
  const shown = open ? recent : recent.slice(0, 3)
  return <>
    {shown.map(b => <article key={b.id} className="ews-win ews-post ews-bulletin"><div className="ews-body">
      <header className="ews-head">
        <a href={profileHref(b.handle)} tabIndex={-1} aria-hidden="true"><Avatar person={{ handle: b.handle, display_name: b.display_name, avatar: null }} size={42} /></a>
        <div className="ews-who"><a className="ews-name" href={profileHref(b.handle)}>{b.display_name}</a>
          <small>@{b.handle} · <time dateTime={b.created_at}>{when(b.created_at)}</time> · <span className="ews-charm">📌 bulletin</span></small></div>
      </header>
      <p className="ews-text">{b.body}</p>
    </div></article>)}
    {recent.length > 3 && <button type="button" className="ews-link ews-bulletin-more" onClick={() => setOpen(v => !v)}>{open ? 'fewer bulletins' : `${recent.length - 3} more bulletins`}</button>}
  </>
}

/** Right-rail boxes on the Home feed. */
export function HomeRailBoxes({ me }: { me: Me }) {
  const { home } = useHomeExtras()
  const [rings, setRings] = useState<(Ring & { nav?: RingNav })[] | null>(null)
  useEffect(() => {
    let alive = true
    social.rings().then(async list => {
      const withNav = await Promise.all(list.filter(r => r.status === 'member').slice(0, 4).map(async r => ({ ...r, nav: await social.ringNav(r.id, me.handle).catch(() => undefined) })))
      if (alive) setRings(withNav)
    }, () => { if (alive) setRings([]) })
    return () => { alive = false }
  }, [me.handle])
  if (!home) return null
  const ringLink = (handle: string | undefined, label: string) => handle ? <a href={profileHref(handle)}>{label}</a> : <span className="ews-muted">{label}</span>
  return <>
    <section className="ews-win"><div className="ews-bar">♡ my page</div><div className="ews-body ews-mypage">
      <p><b aria-hidden="true">👀</b><span><b>{home.views}</b> profile {home.views === 1 ? 'visit' : 'visits'}</span></p>
      <p><b aria-hidden="true">📖</b><span><a href={profileHref(me.handle)}>{home.guestbook.length} recent guestbook {home.guestbook.length === 1 ? 'signature' : 'signatures'}</a></span></p>
      {home.requests > 0 && <p><b aria-hidden="true">✦</b><span><a href={onlineHref('notifications')}>{home.requests} friend {home.requests === 1 ? 'request' : 'requests'} waiting</a></span></p>}
      <div className="ews-row"><a className="ews-btn" href={profileHref(me.handle)}>view my page</a><a className="ews-btn" href={editProfileHref}>✎ edit</a></div>
    </div></section>
    <section className="ews-win"><div className="ews-bar">☆ saved profiles</div><div className="ews-body">
      {!home.saved.length && <p className="ews-muted">Save pages you love with ☆ Save on their profile.</p>}
      {home.saved.slice(0, 6).map(s => <a key={s.handle} className="ews-buddy" href={profileHref(s.handle)}>
        <Avatar person={{ ...s, avatar: null }} size={26} /><span className="ews-buddy-t"><b>{s.display_name}</b><i>@{s.handle}</i></span></a>)}
    </div></section>
    <section className="ews-win"><div className="ews-bar">◎ my webrings</div><div className="ews-body">
      {rings !== null && !rings.length && <p className="ews-muted">You’re not in any webrings yet.</p>}
      {rings?.map(r => <div key={r.id} className="ews-webring"><b>{r.name}</b>
        <small>{ringLink(r.nav?.prev, '◀ prev')} · {ringLink(r.nav?.random, 'random')} · {ringLink(r.nav?.next, 'next ▶')} · {r.members} {r.members === 1 ? 'member' : 'members'}</small></div>)}
      <a className="ews-link" href={onlineHref('discover')}>+ find or start a webring</a>
    </div></section>
  </>
}

/** Discover: search the profile directory, a random profile, your directory listing, and managing webrings. */
export function DiscoverPage() {
  const { me } = useSocial()
  const { home, reload } = useHomeExtras()
  const [query, setQuery] = useState(''); const [tag, setTag] = useState('')
  const [results, setResults] = useState<{ handle: string; display_name: string; tags: string[] }[] | null>(null)
  const [tagsText, setTagsText] = useState('')
  const [rings, setRings] = useState<Ring[] | null>(null)
  const [note, setNote] = useState('')
  const fail = (cause: unknown) => setNote(errorText(cause))
  const loadRings = useCallback(() => { social.rings().then(setRings, () => setRings([])) }, [])
  useEffect(() => { loadRings() }, [loadRings])
  useEffect(() => { if (home) setTagsText(home.tags.join(', ')) }, [home])
  const tags = () => tagsText.split(',').map(t => t.trim()).filter(Boolean)
  const search = (e: FormEvent) => { e.preventDefault(); social.searchProfiles(query, tag).then(setResults, fail) }
  if (!me) return null
  return <>
    {note && <p className="ews-note ews-floating" role="status">{note}</p>}
    <Win title="🔍 discover people">
      <form className="ews-discover" onSubmit={search}>
        <input className="ews-input" value={query} onChange={e => setQuery(e.target.value)} placeholder="search @handles or names" aria-label="Search profiles" />
        <input className="ews-input" value={tag} onChange={e => setTag(e.target.value)} placeholder="interest (e.g. y2k)" aria-label="Interest" />
        <button type="submit" className="ews-btn">search</button>
        <button type="button" className="ews-btn" onClick={() => social.randomProfile().then(h => { if (h) location.href = profileHref(h); else setNote('No profiles in the directory yet.') }, fail)}>🎲 random profile</button>
      </form>
      {results && (!results.length ? <p className="ews-muted">No matching profiles in the directory.</p>
        : results.map(r => <a key={r.handle} className="ews-buddy" href={profileHref(r.handle)}><Avatar person={{ ...r, avatar: null }} size={30} />
          <span className="ews-buddy-t"><b>{r.display_name}</b><i>@{r.handle}{r.tags.length ? ' · ' + r.tags.join(' · ') : ''}</i></span></a>))}
    </Win>
    <Win title="✦ be discoverable">
      <label className="ews-check"><input type="checkbox" checked={!!home?.discoverable} onChange={e => social.setDiscovery(e.target.checked, tags()).then(() => void reload(), fail)} /> List my profile in the directory (only if it’s public and published)</label>
      <label className="ews-field">my interests<input className="ews-input" value={tagsText} onChange={e => setTagsText(e.target.value)} onBlur={() => home && social.setDiscovery(home.discoverable, tags()).then(() => void reload(), fail)} placeholder="y2k, frutiger aero, music" /></label>
    </Win>
    <Win title="◎ webrings">
      {rings === null ? <p className="ews-muted">Loading…</p> : !rings.length && <p className="ews-muted">You’re not in any webrings yet.</p>}
      {rings?.map(r => <div key={r.id} className="ews-webring">
        <b>{r.name}</b> <small>{r.members} {r.members === 1 ? 'member' : 'members'}{r.status === 'pending' ? ' · waiting for approval' : ''}{r.mine ? ' · yours' : ''}</small>
        {r.about && <p>{r.about}</p>}
        <div className="ews-row"><button type="button" className="ews-btn" onClick={() => void navigator.clipboard?.writeText(r.id).then(() => setNote('Ring ID copied. Send it to people you want to invite.'))}>copy ring ID</button>
          {!r.mine && <button type="button" className="ews-btn" onClick={() => social.leaveRing(r.id).then(loadRings, fail)}>leave</button>}</div>
        {r.mine && r.pending.map(h => <div key={h} className="ews-row">@{h} wants to join
          <button type="button" className="ews-btn" onClick={() => social.manageRing(r.id, h, true).then(loadRings, fail)}>approve</button>
          <button type="button" className="ews-btn" onClick={() => social.manageRing(r.id, h, false).then(loadRings, fail)}>decline</button></div>)}
      </div>)}
      <div className="ews-row">
        <button type="button" className="ews-btn" onClick={() => { const name = window.prompt('Webring name', 'the glitter ring')?.trim(); if (name) social.createRing(name, window.prompt('What’s it about? (optional)') || '').then(loadRings, fail) }}>+ start a webring</button>
        <button type="button" className="ews-btn" onClick={() => { const id = window.prompt('Paste the ring ID you were given')?.trim(); if (id) social.joinRing(id).then(s => { setNote(s === 'member' ? 'Joined!' : 'Request sent. The ring’s owner will approve it.'); loadRings() }, fail) }}>join with an ID</button>
      </div>
      <p className="ews-muted">Show ◀ previous · random · next ▶ on your page with the Webring piece in the Visual Designer.</p>
    </Win>
  </>
}
