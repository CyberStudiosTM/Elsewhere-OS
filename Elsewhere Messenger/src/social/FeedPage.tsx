import { useEffect, useState, type FormEvent } from 'react'
import AwayStories from './AwayStories'
import Composer from './Composer'
import { BulletinStack } from './HomeExtras'
import PostCard, { CommentRow, ReblogBox, type PostEvents } from './PostCard'
import { SignInCard, Win } from './SocialShell'
import { useSocial } from './socialContext'
import { errorText, onlineHref, social, tagHref, type Comment, type FeedPage as Page, type Post, type Scope, type ThreadPage } from './socialApi'

/** A list of posts for one scope (home, everything, a tag, a person) with paging and quote box. */
export function PostList({ scope, tag, handle, empty, revision = 0 }: { scope: Scope; tag?: string; handle?: string; empty: React.ReactNode; revision?: number }) {
  const [page, setPage] = useState<Page | null>(null)
  const [error, setError] = useState('')
  const [quoting, setQuoting] = useState<Post | null>(null)
  const [reblogging, setReblogging] = useState<Post | null>(null)
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    let alive = true
    void social.feed(scope, { tag, handle }).then(next => { if (alive) { setPage(next); setError('') } }, cause => { if (alive) setError(errorText(cause)) })
    return () => { alive = false }
  }, [scope, tag, handle, revision, reload])
  const events: PostEvents = {
    onChange: next => setPage(p => p && { ...p, items: p.items.map(item => item.id === next.id ? next : item.repost?.id === next.id && item.plain_repost ? { ...item, repost: next } : item) }),
    onRemoved: id => setPage(p => p && { ...p, items: p.items.filter(item => item.id !== id && !(item.plain_repost && item.repost?.id === id)) }),
    onQuote: post => setQuoting(post),
    onReposted: () => setReload(n => n + 1),
    onReblog: post => setReblogging(post),
  }
  async function more() {
    if (!page || busy) return
    setBusy(true)
    try {
      const next = await social.feed(scope, { tag, handle }, page.items.at(-1))
      setPage({ ...page, items: [...page.items, ...next.items.filter(n => !page.items.some(o => o.id === n.id))], more: next.more })
    } catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  return <>
    {quoting && <Win title="✎ quote post"><Composer quoting={quoting} autoFocus onCancel={() => setQuoting(null)} onPosted={() => { setQuoting(null); setReload(n => n + 1) }} /></Win>}
    {reblogging && <Win title="♻ reblog"><ReblogBox post={reblogging} onCancel={() => setReblogging(null)} onDone={() => { setReblogging(null); setReload(n => n + 1) }} /></Win>}
    {error && <p className="ews-note ews-floating" role="alert">{error}</p>}
    {!page && !error && <p className="ews-loading" role="status">Loading posts…</p>}
    {page && !page.items.length && empty}
    {page?.items.map(post => <PostCard key={post.id} post={post} events={events} />)}
    {page?.more && <button type="button" className="ews-btn ews-wide ews-older" disabled={busy} onClick={() => void more()}>{busy ? 'Loading…' : 'see older posts'}</button>}
    {page && page.items.length > 0 && !page.more && <p className="ews-foot">you’re all caught up ✦</p>}
  </>
}

export default function FeedPage({ explore = false }: { explore?: boolean }) {
  const { me, status } = useSocial()
  const params = new URLSearchParams(location.search)
  const tag = params.get('tag')?.replace(/^#/, '').toLowerCase() || ''
  const [chosen, setScope] = useState<'friends' | 'following' | 'everything' | null>(explore ? 'everything' : null)
  const [revision, setRevision] = useState(0)
  const scope = chosen ?? (me ? (me.friends.length ? 'friends' : 'everything') : null)
  if (!me) return <SignInCard status={status} />
  if (tag) return <>
    <Win title={<>#{tag}</>}><p className="ews-muted">Posts tagged #{tag} from around Elsewhere. <a href={onlineHref('feed')}>Back home</a></p></Win>
    {/^[a-z0-9_]{2,40}$/.test(tag) ? <PostList scope="tag" tag={tag} empty={<Win title="nothing yet"><p>No posts with #{tag} yet. Be the first!</p></Win>} />
      : <Win title="hmm"><p>Tags can use letters, numbers and underscores.</p></Win>}
  </>
  const compose = params.has('compose')
  return <>
    {!explore && <AwayStories friends={me.friends} />}
    {explore && me.trending.length > 0 && <Win title="✦ trending now"><div className="ews-chips">{me.trending.map(t =>
      <a key={t.tag} className="ews-chip" href={tagHref(t.tag)}>#{t.tag} <small>{t.posts}</small></a>)}</div></Win>}
    <Win title="✎ new post" className="ews-compose-win"><Composer autoFocus={compose} onPosted={() => setRevision(n => n + 1)} /></Win>
    {!explore && <div className="ews-chips" role="tablist" aria-label="Show posts from">
      <button type="button" role="tab" className="ews-chip" aria-selected={scope === 'friends'} onClick={() => setScope('friends')}>✦ Friends</button>
      <button type="button" role="tab" className="ews-chip" aria-selected={scope === 'following'} onClick={() => setScope('following')}>Following</button>
      <button type="button" role="tab" className="ews-chip" aria-selected={scope === 'everything'} onClick={() => setScope('everything')}>Everything</button>
    </div>}
    {!explore && scope === 'friends' && <BulletinStack />}
    {scope && <PostList scope={scope} revision={revision} empty={<Win title={scope === 'friends' ? 'quiet in here' : 'nothing yet'}>
      {scope === 'following' ? <p>Follow people from their profiles to see their posts here. <button type="button" className="ews-link" onClick={() => setScope('everything')}>See everything on Elsewhere</button></p>
        : scope === 'friends' ? <p>No posts from your friends yet. <button type="button" className="ews-link" onClick={() => setScope('everything')}>See everything on Elsewhere</button></p>
        : <p>No posts yet. Say hi to Elsewhere!</p>}</Win>} />}
  </>
}

/** One post with its full comment thread (replies grouped one level deep). */
export function PostPage({ id }: { id: string }) {
  const { me, status } = useSocial()
  const [page, setPage] = useState<ThreadPage | null>(null)
  const [error, setError] = useState('')
  const [body, setBody] = useState('')
  const [replyTo, setReplyTo] = useState<Comment | null>(null)
  const [busy, setBusy] = useState(false)
  const [quoting, setQuoting] = useState<Post | null>(null)
  const [reblogging, setReblogging] = useState<Post | null>(null)
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (!me) return
    let alive = true
    void social.thread(id).then(next => { if (alive) setPage(next) }, cause => { if (alive) setError(errorText(cause)) })
    return () => { alive = false }
  }, [id, me, revision])
  useEffect(() => { if (page && location.hash === '#comment') document.getElementById('comment')?.focus() }, [page])
  if (!me) return <SignInCard status={status} />
  const run = async (task: () => Promise<void>) => {
    if (busy) return
    setBusy(true); setError('')
    try { await task() } catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  const send = (event: FormEvent) => {
    event.preventDefault()
    if (!body.trim()) return
    void run(async () => { await social.comment(id, body, replyTo?.id); setBody(''); setReplyTo(null); setRevision(n => n + 1) })
  }
  const remove = (c: Comment) => { if (window.confirm('Remove this comment?')) void run(async () => { await social.remove(c.id); setRevision(n => n + 1) }) }
  const events: PostEvents = {
    onChange: next => setPage(p => p && { ...p, post: next }),
    onRemoved: () => { location.href = onlineHref('feed') },
    onQuote: post => setQuoting(post),
    onReposted: () => setRevision(n => n + 1),
    onReblog: post => setReblogging(post),
  }
  return <>
    {reblogging && <Win title="♻ reblog"><ReblogBox post={reblogging} onCancel={() => setReblogging(null)} onDone={() => { setReblogging(null); setRevision(n => n + 1) }} /></Win>}
    <p className="ews-back"><a href={onlineHref('feed')}>‹ back to home</a></p>
    {error && <p className="ews-note ews-floating" role="alert">{error}</p>}
    {!page && !error && <p className="ews-loading" role="status">Loading…</p>}
    {page?.missing && <Win title="unavailable"><p>This post was removed or isn’t available to you.</p></Win>}
    {quoting && <Win title="✎ quote post"><Composer quoting={quoting} autoFocus onCancel={() => setQuoting(null)} onPosted={() => { setQuoting(null); setRevision(n => n + 1) }} /></Win>}
    {page?.post && <PostCard post={page.post} events={events} full />}
    {page?.post && <Win title={`💬 comments (${page.post.comments})`}>
      <form className="ews-quick ews-quick-big" onSubmit={send}>
        {replyTo && <p className="ews-muted">replying to <b>{replyTo.display_name}</b> <button type="button" className="ews-link" onClick={() => setReplyTo(null)}>cancel</button></p>}
        <textarea id="comment" value={body} onChange={e => setBody(e.target.value)} maxLength={2000} rows={2} disabled={busy}
          placeholder={replyTo ? `reply to ${replyTo.display_name}…` : 'leave a comment…'} aria-label="Comment" />
        <button type="submit" className="ews-btn ews-go" disabled={busy || !body.trim()}>{replyTo ? 'Reply' : 'Comment'}</button>
      </form>
      {!page.items.length && <p className="ews-muted">No comments yet.</p>}
      {page.items.map(c => <div key={c.id} className="ews-thread">
        <CommentRow comment={c} onRemove={() => remove(c)} onReply={() => { setReplyTo(c); document.getElementById('comment')?.focus() }} />
        {c.replies?.map(r => <CommentRow key={r.id} nested comment={r} onRemove={() => remove(r)}
          onReply={() => { setReplyTo(r); setBody(b => b || '@' + r.handle + ' '); document.getElementById('comment')?.focus() }} />)}
      </div>)}
      {page.more && <button type="button" className="ews-btn ews-wide" disabled={busy} onClick={() => void run(async () => {
        const next = await social.thread(id, page.items.at(-1))
        setPage({ ...page, items: [...page.items, ...next.items], more: next.more })
      })}>older comments</button>}
    </Win>}
  </>
}
