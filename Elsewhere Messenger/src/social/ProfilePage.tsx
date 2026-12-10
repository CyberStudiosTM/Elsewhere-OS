import { useEffect, useRef, useState, type FormEvent } from 'react'
import Avatar from './Avatar'
import { PostList } from './FeedPage'
import Composer from './Composer'
import { RichText, SignedPhoto } from './PostCard'
import { SignInCard, Win } from './SocialShell'
import { useSocial } from './socialContext'
import { editProfileHref, errorText, fullProfileHref, messengerHref, onlineHref, postHref, profileHref, social, timeAgo, type Ask, type Post, type SocialProfile } from './socialApi'
import { normalizeDoc, renderProfile, usesDesign, usesLook, type ProfileData } from '../profiles/profileRender'
import { countProfileView, deleteBulletin, getPoll, getProfile, postBulletin, removeGuestbookEntry, signGuestbook, votePoll, webringNav } from '../services/profiles'
import '../profiles/profileRender.css'

type Tab = 'page' | 'photos' | 'posts' | 'journal' | 'guestbook' | 'ask'
const TABS: Record<Tab, string> = { page: '🎨 Page', posts: '✎ Posts', photos: '📷 Photos', journal: '📓 Journal', guestbook: '📖 Guestbook', ask: '❓ Ask' }
type Loaded = Extract<SocialProfile, { status: 'ok' }>
/** Someone's own published design (Visual Designer page or a starter look), or null while they still use the default look. */
const designOf = (data: ProfileData | null) => {
  if (data?.status !== 'ok' || !data.published) return null
  const doc = normalizeDoc(data.doc ?? {})
  return usesDesign(doc) || usesLook(doc) ? data : null
}

/** A profile: the Elsewhere default look until its owner publishes their own design, then their design
 *  under a protected Elsewhere identity bar. Posts, Photos, Journal and Guestbook are always one tab away. */
export default function ProfilePage({ handle }: { handle: string }) {
  const { me, status, refreshMe } = useSocial()
  const askedRaw = new URLSearchParams(location.search).get('tab')
  const asked = askedRaw === 'wall' ? 'guestbook' : askedRaw
  const [tab, setTab] = useState<Tab | null>(asked && asked in TABS ? asked as Tab : null)
  const [profile, setProfile] = useState<SocialProfile | null>(null)
  const [design, setDesign] = useState<ProfileData | null | undefined>(undefined)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const [reported, setReported] = useState(false)
  const [postsRevision, setPostsRevision] = useState(0)
  const ready = status !== 'loading'
  const myId = me?.id
  useEffect(() => {
    if (!ready || !handle) return
    let alive = true
    void social.profile(handle).then(next => { if (alive) setProfile(next) }, cause => { if (alive) setError(errorText(cause)) })
    void getProfile(handle).then(next => { if (alive) setDesign(designOf(next)) }, () => { if (alive) setDesign(null) })
    return () => { alive = false }
  }, [handle, ready, myId, revision])
  if (!handle || status === 'error' || status === 'profile_required') return <SignInCard status={status} />
  if (error) return me ? <Win title="profile"><p role="alert">{error}</p></Win> : <SignInCard status={status} />
  if (!profile || design === undefined) return <p className="ews-loading" role="status">Loading profile…</p>
  if (profile.status !== 'ok') return <Win title="not found"><p>There’s nobody here called @{handle}. <a href={onlineHref('feed')}>Back home</a></p></Win>
  const p = profile
  const shown: Tab = tab ?? (design ? 'page' : 'posts')
  const run = (task: () => Promise<void>) => {
    if (busy) return
    setBusy(true); setError('')
    void task().then(() => { setRevision(n => n + 1); refreshMe() }, cause => setError(errorText(cause))).finally(() => setBusy(false))
  }
  const report = () => {
    const reason = window.prompt(`What’s wrong with @${p.handle}’s profile? (Elsewhere moderators will see this.)`)
    if (reason?.trim()) run(async () => { await social.reportAccount(p.id, reason); setReported(true) })
  }
  const friendButton = !me ? <a className="ews-btn ews-go" href={messengerHref}>Sign in to add friend</a> : {
    self: <><a className="ews-btn ews-go" href={editProfileHref}>Edit profile</a>{p.has_page && !design && <a className="ews-btn" href={fullProfileHref(p.handle)}>Full page</a>}</>,
    friends: <span className="ews-btn ews-static">✓ Friends</span>,
    requested: <span className="ews-btn ews-static">Request sent</span>,
    incoming: <><button type="button" className="ews-btn ews-go" disabled={busy} onClick={() => run(() => social.answerFriend(p.id, true))}>Accept friend</button>
      <button type="button" className="ews-btn" disabled={busy} onClick={() => run(() => social.answerFriend(p.id, false))}>Decline</button></>,
    none: <button type="button" className="ews-btn ews-go" disabled={busy} onClick={() => run(() => social.requestFriend(p.id))}>+ Add friend</button>,
  }[p.friendship]
  const identity = <div className="ews-tools ews-center">{friendButton}
    {me && p.friendship !== 'self' && <a className="ews-btn" href={messengerHref}><img src="/approved/classic-icons/toolbar-mail.png" alt="" />Message</a>}
    {me && p.friendship !== 'self' && p.following !== undefined && <button type="button" className="ews-btn" disabled={busy}
      onClick={() => run(async () => { await social.follow(p.handle, !p.following) })}>{p.following ? '✓ Following' : '+ Follow'}</button>}
    {me && p.friendship !== 'self' && <button type="button" className="ews-btn" disabled={busy || reported} onClick={report}>{reported ? 'Reported' : 'Report'}</button>}
  </div>
  const tabs = (list: Tab[]) => <nav className="ews-ptabs ews-p2-tabs" role="tablist">{list.map(t =>
    <button type="button" role="tab" key={t} aria-selected={shown === t} onClick={() => setTab(t)}>{TABS[t]}</button>)}</nav>
  const self = p.friendship === 'self'
  const panel = <>
    {shown === 'posts' && (me ? <div className="ews-p2-timeline">
      {self && <div className="ews-p2-compose"><Composer onPosted={() => setPostsRevision(n => n + 1)} /></div>}
      <PhotoGrid handle={p.handle} limit={4} onMore={() => setTab('photos')} key={'strip' + postsRevision} />
      <PostList scope="person" handle={p.handle} revision={postsRevision} empty={<p className="ews-muted">No posts yet.</p>} />
    </div> : <p className="ews-muted">Sign in to see {p.display_name}’s posts.</p>)}
    {shown === 'photos' && (me ? <PhotoGrid handle={p.handle} /> : <p className="ews-muted">Sign in to see {p.display_name}’s photos.</p>)}
    {shown === 'journal' && (p.journal ? <article className="ews-journal">
      <h3><a href={onlineHref('journal', p.handle, { entry: p.journal.id })}>{p.journal.title}</a></h3>
      <small>{new Date(p.journal.published_at).toLocaleDateString(undefined, { dateStyle: 'medium' })}{p.journal.tags.length > 0 && ' · ' + p.journal.tags.map(t => '#' + t).join(' ')}</small>
      <p className="ews-text">{p.journal.excerpt}{p.journal.excerpt.length >= 240 && '…'}</p>
      <a className="ews-btn" href={onlineHref('journal', p.handle)}>read {p.display_name}’s journal →</a>
    </article> : <p className="ews-muted">{self ? <>No journal entries yet. <a href={onlineHref('journal')}>Write your first one</a></> : 'No journal entries yet.'}</p>)}
    {shown === 'guestbook' && <Guestbook profile={p} signedIn={Boolean(me)} onChange={() => setRevision(n => n + 1)} />}
    {shown === 'ask' && <AskBox profile={p} signedIn={Boolean(me)} />}
  </>
  const who = <div className="ews-p2-who">
    <h1>{p.display_name}</h1>
    <p className="ews-p2-sub">@{p.handle}{p.mood && <> · feeling <span className="ews-mood">{p.mood}</span></>}</p>
    {p.headline && <p className="ews-p2-bio">{p.headline}</p>}
    <div className="ews-p2-stats"><span><b>{p.counts.friends}</b> friends</span>{p.counts.followers !== undefined && <span><b>{p.counts.followers}</b> followers</span>}<span><b>{p.counts.posts}</b> posts</span>{p.counts.followers === undefined && <span><b>{p.counts.photos}</b> photos</span>}</div>
  </div>

  // Their own design: one window with a compact Elsewhere header and tabs, then the design itself.
  if (design) return <section className="ews-win ews-p2">
    <div className="ews-bar">{p.display_name}’s profile</div>
    <div className="ews-p2-body">
      <div className="ews-p2-head ews-p2-head-slim"><Avatar person={p} size={64} />{who}{identity}</div>
      <div className="ews-p2-main ews-p2-full">
        {tabs(['page', 'posts', 'photos', 'journal', 'guestbook', 'ask'])}
        <div className="ews-p2-panel">{shown === 'page' ? <DesignedPage data={design} onChanged={() => setRevision(n => n + 1)} /> : panel}</div>
      </div>
    </div>
  </section>

  // The Elsewhere default look: one window with a cover header, a sidebar and the timeline.
  return <section className="ews-win ews-p2">
    <div className="ews-bar">{p.display_name}’s profile</div>
    <div className="ews-p2-body">
      <div className="ews-p2-cover" />
      <div className="ews-p2-head"><Avatar person={p} size={168} className="ews-p2-pic" />{who}{identity}</div>
      <div className="ews-p2-cols">
        <aside className="ews-p2-side">
          {p.music && <Box title="♫ profile song">
            <div className="ews-song"><span className="ews-song-pl" aria-hidden="true">▶</span><div><b>{p.music.title || 'my song'}</b>{p.music.artist && <small>{p.music.artist}</small>}</div>
              {p.music.url && <a className="ews-btn" href={p.music.url} target="_blank" rel="noopener noreferrer">Listen</a>}</div>
          </Box>}
          {(p.mood || p.status_line || p.about) && <Box title="✦ details">
            <dl className="ews-kv">{p.mood && <><dt>mood</dt><dd>{p.mood}</dd></>}{p.status_line && <><dt>status</dt><dd>{p.status_line}</dd></>}</dl>
            {p.about && <RichText body={p.about} className="ews-text ews-text-sm" />}
          </Box>}
          {p.top_friends.length > 0 && <Box title={`♡ top ${p.top_friends.length}`}>
            <div className="ews-top8">{p.top_friends.map(f => <a key={f.handle} href={profileHref(f.handle)}><Avatar person={f} size={64} className="ews-sq" /><span>{f.display_name}</span></a>)}</div>
          </Box>}
          {p.locked && <p className="ews-muted ews-center">🔒 {p.display_name}’s profile is private.</p>}
          {self && <p className="ews-muted ews-center ews-p2-note">This is the Elsewhere default look. <a href={editProfileHref}>Customize your profile</a> to make it yours{p.has_page && <> · <a href={fullProfileHref(p.handle)}>full page</a></>}.</p>}
        </aside>
        <section className="ews-p2-main">
          {tabs(['posts', 'photos', 'journal', 'guestbook', 'ask'])}
          <div className="ews-p2-panel">{panel}</div>
        </section>
      </div>
    </div>
  </section>
}

/** A light titled box inside the profile window (the profile itself is the window). */
function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="ews-p2-box"><h2>{title}</h2><div>{children}</div></section>
}

/** The owner's own published design, drawn by the same renderer as their full page. */
function DesignedPage({ data, onChanged }: { data: ProfileData; onChanged: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState('home')
  useEffect(() => {
    if (!host.current) return
    renderProfile(host.current, data, {
      page, onOpenPage: setPage, pageHref: slug => '#' + encodeURIComponent(slug),
      profileHref, getPoll, votePoll, webringNav: id => webringNav(id, data.handle || ''),
      countView: data.handle && data.access !== 'owner' ? () => countProfileView(data.handle!) : undefined,
      onSign: async body => { await signGuestbook(data.handle!, body); onChanged() },
      onRemoveEntry: async id => { await removeGuestbookEntry(id); onChanged() },
      onPostBulletin: async body => { await postBulletin(body); onChanged() },
      onDeleteBulletin: async id => { if (window.confirm('Delete this bulletin?')) { await deleteBulletin(id); onChanged() } },
    })
  }, [data, page, onChanged])
  return <div ref={host} className="ews-designed" />
}

function PhotoGrid({ handle, limit, onMore }: { handle: string; limit?: number; onMore?: () => void }) {
  const [posts, setPosts] = useState<Post[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    void social.feed('photos', { handle }).then(page => { if (alive) setPosts(page.items) }, cause => { if (alive) setError(errorText(cause)) })
    return () => { alive = false }
  }, [handle])
  if (error) return <p role="alert">{error}</p>
  if (!posts) return <p className="ews-muted">Loading photos…</p>
  const tiles = posts.flatMap(post => post.photos.map(photo => ({ post, photo })))
  if (!tiles.length) return limit ? null : <p className="ews-muted">No photos yet.</p>
  if (limit) return <div className="ews-p2-strip">
    <div className="ews-p2-strip-h"><b>📷 latest photos</b>{onMore && <> · <button type="button" className="ews-link" onClick={onMore}>see all</button></>}</div>
    <div className="ews-p2-strip-row">{tiles.slice(0, limit).map(({ post, photo }) => <a key={photo.path} href={postHref(post.id)} className="ews-tile">
      <SignedPhoto photo={photo} className="ews-tile-img" link={false} /></a>)}</div>
  </div>
  return <div className="ews-grid3">{tiles.map(({ post, photo }) => <a key={photo.path} href={postHref(post.id)} className="ews-tile">
    <SignedPhoto photo={photo} className="ews-tile-img" link={false} />
    {Object.values(post.reactions).some(Boolean) && <span>♡ {Object.values(post.reactions).reduce((a, b) => a + (b ?? 0), 0)}</span>}
  </a>)}</div>
}

function Guestbook({ profile: p, signedIn, onChange }: { profile: Loaded; signedIn: boolean; onChange: () => void }) {
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = (task: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true); setError('')
    void task().then(onChange, cause => setError(errorText(cause))).finally(() => setBusy(false))
  }
  const sign = (event: FormEvent) => {
    event.preventDefault()
    if (body.trim()) run(async () => { await social.signGuestbook(p.handle, body); setBody('') })
  }
  return <div className="ews-guestbook">
    {p.can_sign ? <form className="ews-quick ews-quick-big" onSubmit={sign}>
      <textarea value={body} onChange={e => setBody(e.target.value)} maxLength={1000} rows={2} disabled={busy}
        placeholder={`sign ${p.display_name}’s guestbook…`} aria-label="Guestbook message" />
      <button type="submit" className="ews-btn ews-go" disabled={busy || !body.trim()}>Sign</button>
    </form> : p.guestbook_mode === 'off' ? <p className="ews-muted">{p.display_name}’s guestbook is closed.</p>
      : !p.locked && <p className="ews-muted">{signedIn ? `Only ${p.display_name}’s friends can sign this guestbook.` : `Sign in to sign ${p.display_name}’s guestbook.`}</p>}
    {error && <p className="ews-note" role="alert">{error}</p>}
    {p.guestbook.map(g => <div className="ews-comment" key={g.id}>
      <a href={profileHref(g.handle)} tabIndex={-1} aria-hidden="true"><Avatar person={g} size={30} /></a>
      <div><div className="ews-bub ews-bub-guestbook"><a className="ews-name" href={profileHref(g.handle)}>{g.display_name}</a><RichText body={g.body} className="ews-text ews-text-sm" /></div>
        <div className="ews-meta">{timeAgo(g.created_at)}{g.can_remove && <> · <button type="button" className="ews-link" disabled={busy}
          onClick={() => { if (window.confirm('Remove this guestbook entry?')) run(() => social.removeGuestbookEntry(g.id)) }}>remove</button></>}</div></div>
    </div>)}
    {!p.guestbook.length && p.guestbook_mode !== 'off' && !p.locked && <p className="ews-muted">No one has signed yet. Be the first!</p>}
  </div>
}

/** Tumblr-style ask box: ask anything (optionally anonymously); the owner answers and can share it to the feed. */
function AskBox({ profile: p, signedIn }: { profile: Loaded; signedIn: boolean }) {
  const [data, setData] = useState<{ items: Ask[]; can_ask: boolean; mine: boolean; missing?: boolean } | null>(null)
  const [body, setBody] = useState('')
  const [anonymous, setAnonymous] = useState(false)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    let alive = true
    void social.asks(p.handle).then(next => { if (alive) setData(next) }, cause => { if (alive) setNote(errorText(cause)) })
    return () => { alive = false }
  }, [p.handle, revision])
  const run = (task: () => Promise<unknown>, done = '') => {
    if (busy) return
    setBusy(true); setNote('')
    void task().then(() => { setNote(done); setRevision(n => n + 1) }, cause => setNote(errorText(cause))).finally(() => setBusy(false))
  }
  if (!data) return <p className="ews-muted">{note || 'Loading…'}</p>
  if (data.missing) return <p className="ews-muted">The ask box isn’t available.</p>
  return <div className="ews-asks">
    {data.can_ask && <form className="ews-quick ews-quick-big" onSubmit={e => { e.preventDefault(); if (body.trim()) run(async () => { await social.ask(p.handle, body, anonymous); setBody('') }, 'Sent! You’ll get an alert when they answer.') }}>
      <textarea value={body} onChange={e => setBody(e.target.value)} maxLength={500} rows={2} disabled={busy} placeholder={`ask ${p.display_name} anything…`} aria-label="Your question" />
      <span className="ews-tools"><label className="ews-check"><input type="checkbox" checked={anonymous} onChange={e => setAnonymous(e.target.checked)} /> ask anonymously</label>
        <button type="submit" className="ews-btn ews-go" disabled={busy || !body.trim()}>Ask</button></span>
    </form>}
    {!signedIn && <p className="ews-muted">Sign in to ask {p.display_name} a question.</p>}
    {note && <p className="ews-note" role="status">{note}</p>}
    {!data.items.length && <p className="ews-muted">{data.mine ? 'No questions yet. Share your profile so people can ask!' : 'No answered questions yet.'}</p>}
    {data.items.map(k => <div key={k.id} className="ews-ask">
      <div className="ews-askcard"><b>{k.anonymous ? 'anonymous' : k.display_name} asked:</b><p>{k.body}</p></div>
      {k.answer ? <RichText body={k.answer} className="ews-text ews-text-sm" />
        : data.mine && <form className="ews-quick ews-quick-big" onSubmit={e => { e.preventDefault(); const a = answers[k.id]?.trim(); if (a) run(() => social.answer(k.id, a, true), 'Answered and shared to your feed.') }}>
          <textarea value={answers[k.id] ?? ''} onChange={e => setAnswers(x => ({ ...x, [k.id]: e.target.value }))} maxLength={2000} rows={2} placeholder="your answer…" aria-label="Your answer" />
          <button type="submit" className="ews-btn ews-go" disabled={busy || !answers[k.id]?.trim()}>Answer</button>
        </form>}
      <div className="ews-meta">{timeAgo(k.answered_at ?? k.created_at)}{!k.answer && !data.mine && ' · waiting for an answer'}
        {k.can_delete && <> · <button type="button" className="ews-link" disabled={busy} onClick={() => { if (window.confirm('Delete this question?')) run(() => social.deleteAsk(k.id)) }}>delete</button></>}</div>
    </div>)}
  </div>
}
