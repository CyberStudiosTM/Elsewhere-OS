import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import Avatar from './Avatar'
import { Photos, RichText } from './PostCard'
import { SignInCard, Win } from './SocialShell'
import { useSocial } from './socialContext'
import { communityHref, errorText, PHOTO_TYPES, profileHref, social, timeAgo, topicHref, uploadPhoto,
  type Community, type CommunityCard, type Reply, type Sort, type Topic } from './socialApi'

const SORTS: Record<Sort, string> = { hot: '🔥 Hot', new: '✨ New', top_week: '🏆 Top: week', top_all: '🏆 Top: all time' }
const ICONS = ['🫧', '💅', '🌊', '🩸', '🎧', '🐸', '🌙', '🍓', '👾', '🎮', '📷', '✨', '🖤', '🌸', '☕', '🛟']
const COLORS = ['#d8277c', '#1a7ad6', '#4ea623', '#e0a500', '#7d3cc8', '#1b1b2a', '#ff6a3d', '#14a3a3']

/** Communities (e/…): ?communities= list, ?communities=<slug> a community, &post=<id> a thread, &new=1 create. */
export default function CommunitiesPage() {
  const { me, status } = useSocial()
  const params = new URLSearchParams(location.search)
  const slug = (params.get('communities') || '').toLowerCase()
  const post = params.get('post')
  if (!me) return <SignInCard status={status} />
  if (post && /^[0-9a-f-]{36}$/i.test(post)) return <TopicView id={post} />
  if (params.has('new')) return <CommunityForm />
  if (slug && params.has('edit')) return <CommunityForm slug={slug} />
  if (slug) return <CommunityView slug={slug} />
  return <CommunityList />
}

export function CommunityIcon({ c, size = 34 }: { c: Pick<CommunityCard, 'icon' | 'color'>; size?: number }) {
  return <span className="ews-comm-ic" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.5, background: `linear-gradient(${c.color}88, ${c.color})` }}>{c.icon}</span>
}

function CommunityList() {
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<CommunityCard[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    const timer = window.setTimeout(() => void social.communities(query).then(next => { if (alive) setItems(next) }, cause => { if (alive) setError(errorText(cause)) }), query ? 250 : 0)
    return () => { alive = false; window.clearTimeout(timer) }
  }, [query])
  const join = (c: CommunityCard) => void social.join(c.slug, !c.joined).then(next => setItems(list => list && list.map(x => x.slug === c.slug ? next : x)), cause => setError(errorText(cause)))
  return <>
    <Win title="🫧 communities">
      <p className="ews-muted">Find your people, or start a community of your own. Anyone can make an e/ community.</p>
      <div className="ews-tools">
        <input className="ews-input" value={query} onChange={e => setQuery(e.target.value)} placeholder="search communities" aria-label="Search communities" maxLength={40} />
        <a className="ews-btn ews-go" href={communityHref() + '&new=1'}>+ Start a community</a>
      </div>
    </Win>
    {error && <p className="ews-note ews-floating" role="alert">{error}</p>}
    {!items && !error && <p className="ews-loading">Loading communities…</p>}
    {items && <Win title={query ? 'results' : 'popular on Elsewhere'}>
      {!items.length && <p className="ews-muted">No communities match. Start it yourself!</p>}
      {items.map(c => <div className="ews-comm-row" key={c.slug}>
        <a className="ews-comm" href={communityHref(c.slug)}><CommunityIcon c={c} size={42} />
          <span><b>e/{c.slug}</b> · {c.name}<small>{c.members} {c.members === 1 ? 'member' : 'members'} · {c.posts_week} posts this week</small>
            {c.description && <small>{c.description}</small>}</span></a>
        <button type="button" className={'ews-btn' + (c.joined ? '' : ' ews-go')} onClick={() => join(c)} disabled={c.role === 'owner'}>{c.joined ? '✓ Joined' : 'Join'}</button>
      </div>)}
    </Win>}
  </>
}

function CommunityView({ slug }: { slug: string }) {
  const { refreshMe } = useSocial()
  const [sort, setSort] = useState<Sort>('hot')
  const [page, setPage] = useState<{ community: Community; items: Topic[]; more: boolean; missing?: boolean } | null>(null)
  const [error, setError] = useState('')
  const [writing, setWriting] = useState(new URLSearchParams(location.search).has('compose'))
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    let alive = true
    void social.community(slug, sort).then(next => { if (alive) { setPage(next); setError('') } }, cause => { if (alive) setError(errorText(cause)) })
    return () => { alive = false }
  }, [slug, sort, revision])
  if (error && !page) return <Win title="community"><p role="alert">{error}</p></Win>
  if (!page) return <p className="ews-loading">Loading e/{slug}…</p>
  if (page.missing) return <Win title="not found"><p>There’s no e/{slug} yet. <a href={communityHref() + '&new=1'}>Start it!</a></p></Win>
  const c = page.community
  const mod = c.role === 'mod' || c.role === 'owner' || c.role === 'admin'
  const join = () => void social.join(c.slug, !c.joined).then(() => { setRevision(n => n + 1); refreshMe() }, cause => setError(errorText(cause)))
  const update = (next: Topic) => setPage(p => p && { ...p, items: p.items.map(t => t.id === next.id ? next : t) })
  return <div className="ews-cwrap">
    <div className="ews-col">
      <section className="ews-win"><div className="ews-bar">🫧 e/{c.slug}</div>
        <div className="ews-chero" style={{ background: `repeating-linear-gradient(45deg, ${c.color}33 0 14px, ${c.color}18 14px 28px)` }} />
        <div className="ews-body ews-cid">
          <CommunityIcon c={c} size={72} />
          <div><h1>{c.name}</h1><small>e/{c.slug} · {c.members} {c.members === 1 ? 'member' : 'members'}</small></div>
          <span className="ews-spacer" />
          {!c.banned && c.role !== 'owner' && <button type="button" className={'ews-btn' + (c.joined ? '' : ' ews-go')} onClick={join}>{c.joined ? '✓ Joined' : 'Join'}</button>}
          {mod && <a className="ews-btn" href={communityHref(c.slug) + '&edit=1'}>⚙ Settings</a>}
        </div></section>
      {c.banned ? <Win title="banned"><p>You can’t post in e/{c.slug}.</p></Win>
        : writing ? <Win title={`✎ post in e/${c.slug}`}><TopicForm community={c} onDone={() => { setWriting(false); setSort('new'); setRevision(n => n + 1) }} onCancel={() => setWriting(false)} /></Win>
        : <section className="ews-win"><div className="ews-body"><div className="ews-compose-row">
          <button type="button" className="ews-fakefield" onClick={() => setWriting(true)}>create a post in e/{c.slug}</button>
        </div></div></section>}
      <div className="ews-chips" role="tablist">{(Object.keys(SORTS) as Sort[]).map(s =>
        <button type="button" role="tab" key={s} className="ews-chip" aria-selected={sort === s} onClick={() => setSort(s)}>{SORTS[s]}</button>)}</div>
      {error && <p className="ews-note ews-floating" role="alert">{error}</p>}
      {!page.items.length && <Win title="quiet in here"><p>No posts yet. Start the conversation!</p></Win>}
      {page.items.map(t => <TopicCard key={t.id} topic={t} inside onChange={update} onRemoved={() => setRevision(n => n + 1)} />)}
      {page.more && <button type="button" className="ews-btn ews-wide ews-older" onClick={() => void social.community(slug, sort, page.items.length).then(next =>
        setPage(p => p && { ...p, items: [...p.items, ...next.items.filter(n => !p.items.some(o => o.id === n.id))], more: next.more }), cause => setError(errorText(cause)))}>see more</button>}
    </div>
    <CommunitySide c={c} onChange={() => setRevision(n => n + 1)} />
  </div>
}

function CommunitySide({ c, onChange }: { c: Community; onChange: () => void }) {
  const [who, setWho] = useState('')
  const [note, setNote] = useState('')
  const owner = c.role === 'owner' || c.role === 'admin'
  const mod = owner || c.role === 'mod'
  const act = (task: Promise<void>, done: string) => void task.then(() => { setNote(done); setWho(''); onChange() }, cause => setNote(errorText(cause)))
  const handle = who.trim().replace(/^@/, '').toLowerCase()
  return <aside className="ews-col">
    <Win title={`ℹ about e/${c.slug}`}>
      {c.description ? <RichText body={c.description} className="ews-text ews-text-sm" /> : <p className="ews-muted">No description yet.</p>}
      <dl className="ews-kv"><dt>members</dt><dd>{c.members}</dd><dt>this week</dt><dd>{c.posts_week} posts</dd>
        {c.created_at && <><dt>created</dt><dd>{new Date(c.created_at).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</dd></>}</dl>
    </Win>
    {c.rules.length > 0 && <Win title="📜 rules"><ol className="ews-rules">{c.rules.map((r, i) => <li key={i}>{r}</li>)}</ol></Win>}
    {c.mods && c.mods.length > 0 && <Win title="🛡 mods">
      {c.mods.map(m => <a className="ews-buddy" key={m.handle} href={profileHref(m.handle)}><Avatar person={m} size={28} />
        <span className="ews-buddy-t"><b>{m.display_name}</b><i>{m.role === 'owner' ? 'owner' : 'moderator'}</i></span></a>)}
      <p className="ews-muted">Every post has ⚑ Report. Mods can pin, remove and ban.</p>
    </Win>}
    {mod && <Win title="🛠 mod tools">
      <input className="ews-input" value={who} onChange={e => setWho(e.target.value)} placeholder="@handle" aria-label="Member handle" />
      <div className="ews-tools">
        {owner && <button type="button" className="ews-btn" disabled={!handle} onClick={() => act(social.setRole(c.slug, handle, 'mod'), `@${handle} is now a mod.`)}>Make mod</button>}
        {owner && <button type="button" className="ews-btn" disabled={!handle} onClick={() => act(social.setRole(c.slug, handle, 'member'), `@${handle} is a member again.`)}>Remove mod</button>}
        <button type="button" className="ews-btn ews-danger" disabled={!handle} onClick={() => { if (window.confirm(`Ban @${handle} from e/${c.slug}?`)) act(social.ban(c.slug, handle, true), `@${handle} is banned.`) }}>Ban</button>
        <button type="button" className="ews-btn" disabled={!handle} onClick={() => act(social.ban(c.slug, handle, false), `@${handle} can come back.`)}>Unban</button>
      </div>
      {note && <p className="ews-note" role="status">{note}</p>}
    </Win>}
  </aside>
}

function Votes({ score, mine, onVote, small = false }: { score: number; mine: 1 | -1 | null; onVote: (v: -1 | 0 | 1) => void; small?: boolean }) {
  return <div className={'ews-votes' + (small ? ' ews-votes-sm' : '')}>
    <button type="button" aria-label="Upvote" aria-pressed={mine === 1} className={mine === 1 ? 'ews-up ews-on' : 'ews-up'} onClick={() => onVote(mine === 1 ? 0 : 1)}>▲</button>
    <b>{score}</b>
    <button type="button" aria-label="Downvote" aria-pressed={mine === -1} className={mine === -1 ? 'ews-dn ews-on' : 'ews-dn'} onClick={() => onVote(mine === -1 ? 0 : -1)}>▼</button>
  </div>
}

function TopicCard({ topic: t, onChange, onRemoved, full = false, inside = false }: { topic: Topic; onChange: (t: Topic) => void; onRemoved: () => void; full?: boolean; inside?: boolean }) {
  const [note, setNote] = useState('')
  const vote = (v: -1 | 0 | 1) => void social.vote(t.id, v).then(r => onChange({ ...t, score: r.score, my_vote: r.my_vote }), cause => setNote(errorText(cause)))
  const report = () => { const why = window.prompt('What’s wrong with this post?'); if (why?.trim()) void social.report(t.id, why).then(() => setNote('Thanks. Mods will take a look.'), cause => setNote(errorText(cause))) }
  const remove = () => { if (window.confirm('Remove this post?')) void social.remove(t.id).then(onRemoved, cause => setNote(errorText(cause))) }
  const pin = () => void social.pin(t.id, !t.pinned).then(() => onChange({ ...t, pinned: !t.pinned }), cause => setNote(errorText(cause)))
  const href = topicHref(t.id, t.community?.slug)
  return <article className="ews-win"><div className="ews-body ews-topic">
    <Votes score={t.score} mine={t.my_vote} onVote={vote} />
    <div className="ews-topic-main">
      <small className="ews-muted">{t.pinned && <span className="ews-charm ews-charm-pin">📌 pinned</span>} {t.community && !full && !inside && <><a href={communityHref(t.community.slug)}><b>e/{t.community.slug}</b></a> · </>}
        posted by <a href={profileHref(t.handle)}>@{t.handle}</a> · {timeAgo(t.created_at)} {t.flair && <span className="ews-charm">✦ {t.flair}</span>}</small>
      {full ? <h1 className="ews-topic-title">{t.title}</h1> : <h3 className="ews-topic-title"><a href={href}>{t.title}</a></h3>}
      {t.body && (full ? <RichText body={t.body} /> : <p className="ews-topic-text">{t.body}</p>)}
      <Photos photos={full ? t.photos : t.photos.slice(0, 1)} />
      <div className="ews-mini">
        <a href={href}>💬 {t.comments} {t.comments === 1 ? 'comment' : 'comments'}</a>
        <button type="button" className="ews-link" onClick={() => void navigator.clipboard.writeText(new URL(href, location.href).href).then(() => setNote('Link copied.'))}>↗ share</button>
        {!t.mine && <button type="button" className="ews-link" onClick={report}>⚑ report</button>}
        {t.can_pin && <button type="button" className="ews-link" onClick={pin}>{t.pinned ? 'unpin' : '📌 pin'}</button>}
        {t.can_remove && <button type="button" className="ews-link" onClick={remove}>{t.mine ? 'delete' : 'remove'}</button>}
      </div>
      {note && <p className="ews-note" role="status">{note}</p>}
    </div>
  </div></article>
}

function TopicForm({ community: c, onDone, onCancel }: { community: Community; onDone: () => void; onCancel: () => void }) {
  const { account } = useSocial()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [flair, setFlair] = useState<string | null>(null)
  const [photos, setPhotos] = useState<{ file: File; url: string; alt: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const files = useRef<HTMLInputElement>(null)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!title.trim() || busy || photos.some(p => !p.alt.trim())) return
    setBusy(true); setError('')
    try {
      const paths: string[] = []
      for (const p of photos) paths.push(await uploadPhoto(account!, p.file))
      await social.postTopic(c.slug, { title, body, flair, photos: paths, alts: photos.map(p => p.alt.trim()) })
      photos.forEach(p => URL.revokeObjectURL(p.url))
      onDone()
    } catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  return <form className="ews-compose ews-form" onSubmit={e => void submit(e)}><fieldset disabled={busy}>
    <input className="ews-input" value={title} onChange={e => setTitle(e.target.value)} maxLength={200} required placeholder="title" aria-label="Title" autoFocus />
    <textarea value={body} onChange={e => setBody(e.target.value)} maxLength={8000} rows={5} placeholder="text (optional)" aria-label="Post text" />
    {c.flairs.length > 0 && <div className="ews-chips" role="group" aria-label="Pick a charm">{c.flairs.map(f => <button type="button" key={f} className="ews-chip" aria-selected={flair === f} onClick={() => setFlair(flair === f ? null : f)}>✦ {f}</button>)}</div>}
    {photos.length > 0 && <div className="ews-picked">{photos.map((p, i) => <div key={p.url} className="ews-picked-one">
      <img src={p.url} alt="" />
      <button type="button" className="ews-x" aria-label="Remove photo" onClick={() => setPhotos(photos.filter(x => x !== p))}>×</button>
      <input value={p.alt} maxLength={180} required placeholder="describe this photo" aria-label={`Photo ${i + 1} description`}
        onChange={e => setPhotos(photos.map(x => x === p ? { ...x, alt: e.target.value } : x))} />
    </div>)}</div>}
    <div className="ews-tools">
      <input ref={files} type="file" hidden multiple accept={Object.keys(PHOTO_TYPES).join(',')} onChange={e => {
        const next = [...(e.target.files ?? [])].filter(f => f.type in PHOTO_TYPES && f.size <= 3145728)
        setPhotos(cur => [...cur, ...next.map(file => ({ file, url: URL.createObjectURL(file), alt: '' }))].slice(0, 4))
        e.target.value = ''
      }} />
      <button type="button" className="ews-btn" disabled={photos.length >= 4} onClick={() => files.current?.click()}><img src="/approved/classic-icons/toolbar-picture.png" alt="" />Photo</button>
      <span className="ews-spacer" />
      <button type="button" className="ews-btn" onClick={onCancel}>Cancel</button>
      <button type="submit" className="ews-btn ews-go" disabled={!title.trim() || photos.some(p => !p.alt.trim())}>{busy ? 'Posting…' : 'Post'}</button>
    </div>
    {error && <p className="ews-note" role="alert">{error}</p>}
  </fieldset></form>
}

type Node = Reply & { kids: Node[] }
function TopicView({ id }: { id: string }) {
  const [sort, setSort] = useState<'best' | 'new' | 'old'>('best')
  const [page, setPage] = useState<{ post: Topic; items: Reply[]; community: Community | null; missing?: boolean } | null>(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    let alive = true
    void social.topic(id, sort).then(next => { if (alive) setPage(next) }, cause => { if (alive) setError(errorText(cause)) })
    return () => { alive = false }
  }, [id, sort, revision])
  const tree = useMemo(() => {
    const nodes = new Map<string, Node>((page?.items ?? []).map(r => [r.id, { ...r, kids: [] }]))
    const roots: Node[] = []
    for (const n of nodes.values()) (n.reply_to && nodes.get(n.reply_to) ? nodes.get(n.reply_to)!.kids : roots).push(n)
    return roots
  }, [page])
  if (error) return <Win title="thread"><p role="alert">{error}</p></Win>
  if (!page) return <p className="ews-loading">Loading thread…</p>
  if (page.missing) return <Win title="unavailable"><p>This thread was removed or isn’t available. <a href={communityHref()}>Back to communities</a></p></Win>
  const c = page.community
  const canReply = !c?.banned
  return <>
    <p className="ews-back"><a href={c ? communityHref(c.slug) : communityHref()}>‹ {c ? `e/${c.slug}` : 'communities'}</a></p>
    <TopicCard topic={page.post} full onChange={t => setPage(p => p && { ...p, post: t })} onRemoved={() => { location.href = c ? communityHref(c.slug) : communityHref() }} />
    <Win title={`💬 comments (${page.items.length})`}>
      {canReply ? <ReplyBox post={id} onDone={() => setRevision(n => n + 1)} /> : <p className="ews-muted">You can’t reply in this community.</p>}
      <div className="ews-chips">{(['best', 'new', 'old'] as const).map(s => <button type="button" key={s} className="ews-chip" aria-selected={sort === s} onClick={() => setSort(s)}>{s}</button>)}</div>
      {!tree.length && <p className="ews-muted">No comments yet. Say something!</p>}
      {tree.map(n => <ReplyNode key={n.id} node={n} post={id} depth={0} canReply={canReply} onChange={() => setRevision(x => x + 1)} />)}
    </Win>
  </>
}

function ReplyBox({ post, replyTo, onDone, onCancel }: { post: string; replyTo?: string; onDone: () => void; onCancel?: () => void }) {
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const send = (event: FormEvent) => {
    event.preventDefault()
    if (!body.trim() || busy) return
    setBusy(true); setError('')
    void social.replyTopic(post, body, replyTo).then(() => { setBody(''); onDone() }, cause => setError(errorText(cause))).finally(() => setBusy(false))
  }
  return <form className="ews-quick ews-quick-big" onSubmit={send}>
    <textarea value={body} onChange={e => setBody(e.target.value)} maxLength={8000} rows={2} disabled={busy} autoFocus={Boolean(replyTo)}
      placeholder={replyTo ? 'write a reply…' : 'what are your thoughts?'} aria-label="Reply" />
    <span className="ews-tools">{onCancel && <button type="button" className="ews-btn" onClick={onCancel}>Cancel</button>}
      <button type="submit" className="ews-btn ews-go" disabled={busy || !body.trim()}>Reply</button></span>
    {error && <p className="ews-note" role="alert">{error}</p>}
  </form>
}

function ReplyNode({ node: n, post, depth, canReply, onChange }: { node: Node; post: string; depth: number; canReply: boolean; onChange: () => void }) {
  const [score, setScore] = useState({ score: n.score, my_vote: n.my_vote })
  const [replying, setReplying] = useState(false)
  const [folded, setFolded] = useState(false)
  const vote = (v: -1 | 0 | 1) => void social.vote(n.id, v).then(setScore, () => {})
  const report = () => { const why = window.prompt('What’s wrong with this comment?'); if (why?.trim()) void social.report(n.id, why).catch(() => {}) }
  return <div className={'ews-rnode' + (depth ? ' ews-rnode-kid' : '')}>
    <div className="ews-rhead">
      <Avatar person={n} size={24} />
      <a className="ews-name" href={profileHref(n.handle)}>{n.display_name}</a>{n.op && <span className="ews-charm ews-charm-op">OP</span>}
      <small className="ews-muted">{timeAgo(n.created_at)}</small>
      {n.kids.length > 0 && <button type="button" className="ews-link" onClick={() => setFolded(f => !f)}>{folded ? `[+${n.kids.length}]` : '[−]'}</button>}
    </div>
    {!folded && <>
      <RichText body={n.body} className="ews-text ews-text-sm" />
      <div className="ews-mini">
        <Votes small score={score.score} mine={score.my_vote} onVote={vote} />
        {canReply && <button type="button" className="ews-link" onClick={() => setReplying(r => !r)}>reply</button>}
        {!n.mine && <button type="button" className="ews-link" onClick={report}>report</button>}
        {n.can_remove && <button type="button" className="ews-link" onClick={() => { if (window.confirm('Remove this comment?')) void social.remove(n.id).then(onChange) }}>remove</button>}
      </div>
      {replying && <ReplyBox post={post} replyTo={n.id} onCancel={() => setReplying(false)} onDone={() => { setReplying(false); onChange() }} />}
      {n.kids.map(k => <ReplyNode key={k.id} node={k} post={post} depth={depth + 1} canReply={canReply} onChange={onChange} />)}
    </>}
  </div>
}

function CommunityForm({ slug }: { slug?: string }) {
  const [form, setForm] = useState({ slug: slug ?? '', name: '', description: '', icon: '🫧', color: '#d8277c', rules: '', flairs: '' })
  const [loaded, setLoaded] = useState(!slug)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!slug) return
    void social.community(slug, 'new').then(p => {
      if (p.missing) { setError('This community doesn’t exist.'); return }
      const c = p.community
      setForm({ slug: c.slug, name: c.name, description: c.description, icon: c.icon, color: c.color, rules: c.rules.join('\n'), flairs: c.flairs.join(', ') })
      setLoaded(true)
    }, cause => setError(errorText(cause)))
  }, [slug])
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm(f => ({ ...f, [k]: e.target.value }))
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setError('')
    const data = { ...form, slug: form.slug.trim().toLowerCase(), rules: form.rules.split('\n').map(r => r.trim()).filter(Boolean).slice(0, 10),
      flairs: form.flairs.split(',').map(r => r.trim()).filter(Boolean).slice(0, 12) }
    try {
      if (slug) await social.updateCommunity(data)
      else await social.createCommunity(data)
      location.href = communityHref(data.slug)
    } catch (cause) { setError(errorText(cause)); setBusy(false) }
  }
  if (!loaded) return error ? <Win title="community"><p role="alert">{error}</p></Win> : <p className="ews-loading">Loading…</p>
  return <Win title={slug ? `⚙ e/${slug} settings` : '✦ start a community'}>
    <form className="ews-form" onSubmit={e => void submit(e)}><fieldset disabled={busy}>
      <label>e/ name<input className="ews-input" value={form.slug} onChange={set('slug')} disabled={Boolean(slug)} required pattern="[a-zA-Z0-9_]{3,24}" maxLength={24} placeholder="skinmakers" />
        <small>3–24 letters, numbers or underscores. This can’t change later.</small></label>
      <label>display name<input className="ews-input" value={form.name} onChange={set('name')} required maxLength={40} placeholder="Skin Makers" /></label>
      <label>what’s it about?<textarea value={form.description} onChange={set('description')} maxLength={300} rows={3} /></label>
      <div><b>icon</b><div className="ews-chips">{ICONS.map(i => <button type="button" key={i} className="ews-chip" aria-selected={form.icon === i} onClick={() => setForm(f => ({ ...f, icon: i }))}>{i}</button>)}</div></div>
      <div><b>color</b><div className="ews-chips">{COLORS.map(c => <button type="button" key={c} className="ews-swatch" aria-label={c} aria-selected={form.color === c} style={{ background: c }} onClick={() => setForm(f => ({ ...f, color: c }))} />)}</div></div>
      <label>rules <small>(one per line, up to 10)</small><textarea value={form.rules} onChange={set('rules')} rows={4} placeholder={'be nice\ncredit the artist'} /></label>
      <label>post charms <small>(comma separated, up to 12)</small><input className="ews-input" value={form.flairs} onChange={set('flairs')} placeholder="Showcase, Help, WIP" /></label>
      <div className="ews-tools"><CommunityIcon c={form} size={42} /><b>e/{form.slug || 'name'}</b><span className="ews-spacer" />
        <a className="ews-btn" href={slug ? communityHref(slug) : communityHref()}>Cancel</a>
        <button type="submit" className="ews-btn ews-go">{busy ? 'Saving…' : slug ? 'Save' : 'Create'}</button></div>
      {error && <p className="ews-note" role="alert">{error}</p>}
    </fieldset></form>
  </Win>
}
