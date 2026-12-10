import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import Avatar from './Avatar'
import { errorText, onlineHref, photoUrl, pieces, postHref, profileHref, REACTIONS, social, tagHref, timeAgo, type Comment, type Photo, type Post, type Reaction } from './socialApi'

/** Post text with #tags, @mentions and links made clickable (never HTML). */
export function RichText({ body, className = 'ews-text' }: { body: string; className?: string }) {
  if (!body) return null
  return <p className={className}>{pieces(body).map((p, i) =>
    p.kind === 'tag' ? <a key={i} className="ews-tag" href={tagHref(p.value)}>{p.text}</a>
    : p.kind === 'mention' ? <a key={i} className="ews-tag" href={profileHref(p.value)}>{p.text}</a>
    : p.kind === 'link' ? <a key={i} href={p.value} target="_blank" rel="noopener noreferrer nofollow ugc">{p.text}</a>
    : <span key={i}>{p.text}</span>)}</p>
}

export function Photos({ photos }: { photos: Photo[] }) {
  if (!photos.length) return null
  return <div className={'ews-photos ews-photos-' + photos.length}>{photos.map(p => <SignedPhoto key={p.path} photo={p} />)}</div>
}
export function SignedPhoto({ photo, className, link = true }: { photo: Photo; className?: string; link?: boolean }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void photoUrl(photo.path).then(next => { if (alive) setUrl(next) })
    return () => { alive = false }
  }, [photo.path])
  if (url && !link) return <img className={className} src={url} alt={photo.alt} loading="lazy" referrerPolicy="no-referrer" />
  return url ? <a className={className} href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={photo.alt} loading="lazy" referrerPolicy="no-referrer" /></a>
    : <span className={'ews-photo-wait ' + (className ?? '')} role="img" aria-label={photo.alt} />
}

function Byline({ post, extra, menu }: { post: Pick<Post, 'handle' | 'display_name' | 'avatar' | 'created_at' | 'mood'> & { id: string }; extra?: ReactNode; menu?: ReactNode }) {
  return <header className="ews-head">
    <a href={profileHref(post.handle)} tabIndex={-1} aria-hidden="true"><Avatar person={post} /></a>
    <div className="ews-who">
      <a className="ews-name" href={profileHref(post.handle)}>{post.display_name}</a>{extra}
      <small>@{post.handle} · <a href={postHref(post.id)}><time dateTime={post.created_at} title={new Date(post.created_at).toLocaleString()}>{timeAgo(post.created_at)}</time></a>
        {post.mood && <> · feeling <span className="ews-mood">{post.mood}</span></>}</small>
    </div>
    {menu}
  </header>
}

function Menu({ items }: { items: Array<[string, () => void] | false> }) {
  const [open, setOpen] = useState(false)
  const list = items.filter(Boolean) as Array<[string, () => void]>
  if (!list.length) return null
  return <div className="ews-menu" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
    <button type="button" className="ews-more" aria-label="More" aria-expanded={open} onClick={() => setOpen(v => !v)}>⋯</button>
    {open && <div className="ews-menu-list" role="menu">{list.map(([label, run]) =>
      <button type="button" role="menuitem" key={label} onClick={() => { setOpen(false); run() }}>{label}</button>)}</div>}
  </div>
}

export type PostEvents = {
  onChange: (post: Post) => void
  onRemoved: (id: string) => void
  onQuote: (post: Post) => void
  onReposted: () => void
  /** Tumblr-style: reblog with an optional note (keeps the chain). */
  onReblog?: (post: Post) => void
}

/** One post in a feed: plain reposts show the original with a "reposted" line. */
export default function PostCard({ post: shown, events, full = false }: { post: Post; events: PostEvents; full?: boolean }) {
  const post = shown.plain_repost && shown.repost ? shown.repost : shown
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [comment, setComment] = useState('')
  const [copied, setCopied] = useState(false)
  const run = async (task: () => Promise<void>) => {
    if (busy) return
    setBusy(true); setNote('')
    try { await task() } catch (cause) { setNote(errorText(cause)) } finally { setBusy(false) }
  }
  const react = (reaction: Reaction) => run(async () => {
    const next = await social.react(post.id, post.my_reaction === reaction ? null : reaction)
    events.onChange(shown.plain_repost ? { ...shown, repost: next } : next)
  })
  const repost = () => run(async () => {
    await social.publish({ body: '', repostOf: post.id })
    events.onReposted()
  })
  const share = () => run(async () => {
    const link = new URL(postHref(post.id), location.href).href
    if (navigator.share) await navigator.share({ url: link, title: 'Elsewhere' }).catch(() => {})
    else { await navigator.clipboard.writeText(link); setCopied(true) }
  })
  const report = () => {
    const reason = window.prompt('What’s wrong with this post? (Elsewhere moderators will see this.)')
    if (reason?.trim()) void run(async () => { await social.report(post.id, reason); setNote('Thanks. Our moderators will take a look.') })
  }
  const remove = (id: string, label: string) => {
    if (window.confirm(`Remove this ${label}?`)) void run(async () => { await social.remove(id); events.onRemoved(id) })
  }
  const sendComment = (event: FormEvent) => {
    event.preventDefault()
    if (!comment.trim()) return
    void run(async () => {
      const made = await social.comment(post.id, comment)
      setComment('')
      const next = { ...post, comments: post.comments + 1, latest: [...post.latest, made].slice(-2) }
      events.onChange(shown.plain_repost ? { ...shown, repost: next } : next)
    })
  }
  const total = Object.values(post.reactions).reduce((a, b) => a + (b ?? 0), 0)

  return <article className="ews-win ews-post"><div className="ews-body">
    {shown.plain_repost && <p className="ews-reposted">↻ <a href={profileHref(shown.handle)}>{shown.mine ? 'You' : shown.display_name}</a> reposted
      {shown.mine && <button type="button" className="ews-link" disabled={busy} onClick={() => remove(shown.id, 'repost')}>undo</button>}</p>}
    <Byline post={post} menu={<Menu items={[
      ['Copy link', () => void run(async () => { await navigator.clipboard.writeText(new URL(postHref(post.id), location.href).href); setCopied(true) })],
      !post.mine && ['Report', report],
      post.can_remove && [post.mine ? 'Delete post' : 'Remove post (mod)', () => remove(post.id, 'post')],
    ]} />} />
    {post.reblog && post.chain && post.chain.length > 0 ? <div className="ews-chain">
      {post.chain.map(link => <div key={link.id} className="ews-chain-link">
        <a className="ews-chain-who" href={profileHref(link.handle)}><Avatar person={link} size={22} />{link.display_name}:</a>
        <RichText body={link.body} /><Photos photos={link.photos} />
      </div>)}
      {(post.body || post.photos.length > 0) && <div className="ews-chain-link">
        <a className="ews-chain-who" href={profileHref(post.handle)}><Avatar person={post} size={22} />{post.display_name}:</a>
        <RichText body={post.body} />
      </div>}
    </div> : <>
      {post.ask && <div className="ews-askcard"><b>{post.ask.anonymous ? 'anonymous' : post.ask.display_name} asked:</b><p>{post.ask.body}</p></div>}
      <RichText body={post.body} />
    </>}
    {!post.reblog && <Photos photos={post.photos} />}
    {post.journal && <a className="ews-quote ews-journal-card" href={onlineHref('journal', post.journal.handle, { entry: post.journal.id })}>
      <small>📓 {post.journal.display_name}’s journal</small><b>{post.journal.title}</b>
      <span className="ews-quote-text">{post.journal.excerpt}</span>
      {post.journal.tags.length > 0 && <small>{post.journal.tags.map(t => '#' + t).join(' ')}</small>}
    </a>}
    {post.now_playing && <p className="ews-np">▶ now playing: <b>{post.now_playing}</b></p>}
    {post.repost && !shown.plain_repost && !post.reblog && <Quote post={post.repost} />}
    {(total > 0 || post.comments > 0 || post.reposts > 0) && <div className="ews-tally">
      <span>{(Object.keys(REACTIONS) as Reaction[]).filter(r => post.reactions[r]).map(r => <span key={r} className={'ews-rx ews-rx-' + r}>{REACTIONS[r].icon} {post.reactions[r]}</span>)}</span>
      <span>{post.comments > 0 && <a href={postHref(post.id)}>{post.comments} {post.comments === 1 ? 'comment' : 'comments'}</a>}
        {post.reposts > 0 && <> · {post.reposts} {post.reposts === 1 ? 'repost' : 'reposts'}</>}
        {(post.notes ?? 0) > 0 && <> · <b>{post.notes} {post.notes === 1 ? 'note' : 'notes'}</b></>}</span>
    </div>}
    <div className="ews-acts">
      {(Object.keys(REACTIONS) as Reaction[]).map(r => <button type="button" key={r} disabled={busy} aria-pressed={post.my_reaction === r}
        className={post.my_reaction === r ? 'ews-hit ews-hit-' + r : undefined} onClick={() => void react(r)} title={REACTIONS[r].label}>
        <span aria-hidden="true">{REACTIONS[r].icon}</span> <span className="ews-act-l">{REACTIONS[r].label}</span></button>)}
      {!full && <a href={postHref(post.id) + '#comment'}><span aria-hidden="true">💬</span> <span className="ews-act-l">Comment</span></a>}
      <RepostButton busy={busy} reposted={post.reposted} onRepost={() => void repost()} onQuote={() => events.onQuote(post)}
        onReblog={events.onReblog && (() => events.onReblog!(shown.plain_repost ? post : shown))} />
      <button type="button" disabled={busy} onClick={() => void share()}><span aria-hidden="true">↗</span> <span className="ews-act-l">{copied ? 'Copied' : 'Share'}</span></button>
    </div>
    {note && <p className="ews-note" role="status">{note}</p>}
    {!full && <>
      {post.comments > post.latest.length && <a className="ews-more-comments" href={postHref(post.id)}>view all {post.comments} comments</a>}
      {post.latest.map(c => <CommentRow key={c.id} comment={c} onRemove={() => remove(c.id, 'comment')} />)}
      <form className="ews-quick" onSubmit={sendComment}>
        <input value={comment} onChange={e => setComment(e.target.value)} maxLength={2000} placeholder="write a comment…" aria-label="Write a comment" disabled={busy} />
        {comment.trim() && <button type="submit" className="ews-btn" disabled={busy}>Send</button>}
      </form>
    </>}
  </div></article>
}

function RepostButton({ busy, reposted, onRepost, onQuote, onReblog }: { busy: boolean; reposted: boolean; onRepost: () => void; onQuote: () => void; onReblog?: () => void }) {
  const [open, setOpen] = useState(false)
  return <div className="ews-menu ews-repost" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
    <button type="button" disabled={busy} aria-expanded={open} className={reposted ? 'ews-hit ews-hit-repost' : undefined} onClick={() => setOpen(v => !v)}>
      <span aria-hidden="true">↻</span> <span className="ews-act-l">{reposted ? 'Reposted' : 'Repost'}</span></button>
    {open && <div className="ews-menu-list" role="menu">
      <button type="button" role="menuitem" onClick={() => { setOpen(false); onRepost() }}>{reposted ? 'Undo repost' : '↻ Repost'}</button>
      <button type="button" role="menuitem" onClick={() => { setOpen(false); onQuote() }}>✎ Quote</button>
      {onReblog && <button type="button" role="menuitem" onClick={() => { setOpen(false); onReblog() }}>♻ Reblog with a note</button>}
    </div>}
  </div>
}

export function Quote({ post }: { post: Post | null }) {
  if (!post) return <div className="ews-quote ews-muted">This post is no longer available.</div>
  return <a className="ews-quote" href={postHref(post.id)}>
    <span className="ews-head"><Avatar person={post} size={26} /><span className="ews-who"><b>{post.display_name}</b> <small>@{post.handle} · {timeAgo(post.created_at)}</small></span></span>
    {post.body && <span className="ews-quote-text">{post.body}</span>}
    {post.photos.length > 0 && <span className="ews-muted">📷 {post.photos.length} {post.photos.length === 1 ? 'photo' : 'photos'}</span>}
  </a>
}

export function CommentRow({ comment, onRemove, onReply, nested = false }: { comment: Comment; onRemove: () => void; onReply?: () => void; nested?: boolean }) {
  return <div className={'ews-comment' + (nested ? ' ews-comment-reply' : '')}>
    <a href={profileHref(comment.handle)} tabIndex={-1} aria-hidden="true"><Avatar person={comment} size={30} /></a>
    <div>
      <div className="ews-bub"><a className="ews-name" href={profileHref(comment.handle)}>{comment.display_name}</a><RichText body={comment.body} className="ews-text ews-text-sm" /></div>
      <div className="ews-meta"><time dateTime={comment.created_at}>{timeAgo(comment.created_at)}</time>
        {onReply && <> · <button type="button" className="ews-link" onClick={onReply}>reply</button></>}
        {comment.can_remove && <> · <button type="button" className="ews-link" onClick={onRemove}>remove</button></>}
      </div>
    </div>
  </div>
}

/** Reblog box: an optional note (and #tags) added to the chain. */
export function ReblogBox({ post, onDone, onCancel }: { post: Post; onDone: () => void; onCancel: () => void }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const send = (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    void social.share(note, { reblogOf: post.id }).then(onDone, cause => setError(errorText(cause))).finally(() => setBusy(false))
  }
  return <form className="ews-compose" onSubmit={send}><fieldset disabled={busy}>
    <Quote post={post} />
    <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={2000} rows={2} autoFocus placeholder="add a note and #tags (optional)" aria-label="Reblog note" />
    <div className="ews-tools"><span className="ews-spacer" />
      <button type="button" className="ews-btn" onClick={onCancel}>Cancel</button>
      <button type="submit" className="ews-btn ews-go">{busy ? 'Reblogging…' : '♻ Reblog'}</button></div>
    {error && <p className="ews-note" role="alert">{error}</p>}
  </fieldset></form>
}
