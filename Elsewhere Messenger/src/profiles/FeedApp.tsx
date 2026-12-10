import { useEffect, useState, type FormEvent } from 'react'
import { cloud } from '../services/connectedClient'
import OnlineShell, { messengerHref, onlineHref } from './OnlineShell'
import './FeedApp.css'

const BUCKET = 'elsewhere-feed-photos'
const PHOTOS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' } as const
const REACTIONS = { like: 'Like', love: 'Love', sparkle: 'Sparkle' } as const
type Reaction = keyof typeof REACTIONS
type Comment = { id: string; body: string; created_at: string; handle: string; display_name: string; mine: boolean }
type Post = Comment & {
  photo_path: string | null; photo_alt: string | null; comments: number
  my_reaction: Reaction | null; reactions: Partial<Record<Reaction, number>>
}
type FeedPage = { post: Post | null; items: Array<Post | Comment>; more: boolean; missing?: boolean }
const when = (stamp: string) => new Date(stamp).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Please try again.'

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  if (!cloud) throw new Error('Elsewhere Accounts are unavailable.')
  const { data, error } = await cloud.rpc(name, args)
  if (error) throw new Error(error.code === 'PGRST202' ? 'The updated Feed is coming soon.' : error.message)
  return data as T
}

export default function FeedApp() {
  const postId = new URLSearchParams(location.search).get('feed') || null
  const valid = !postId || /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(postId)
  const [account, setAccount] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    if (!cloud) { setAccount(null); return }
    const { data } = cloud.auth.onAuthStateChange((_event, session) => setAccount(session?.user.id ?? null))
    return () => data.subscription.unsubscribe()
  }, [])
  return <OnlineShell section="feed" title="Community Feed" subtitle="Share an update and catch up with people around Elsewhere.">
    {account === undefined ? <p className="ew-online-note" role="status">Opening Feed…</p>
      : !account ? <div className="ew-online-signin"><p>Sign in to read and post.</p><a className="ew-online-primary" href={messengerHref}>Sign in</a></div>
      : !valid ? <p className="ew-online-note">This post is unavailable. <a href={onlineHref('feed')}>Back to Feed</a></p>
      : <Feed key={account} account={account} postId={postId} />}
  </OnlineShell>
}

function Feed({ account, postId }: { account: string; postId: string | null }) {
  const [page, setPage] = useState<FeedPage | null>(null)
  const [body, setBody] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const [alt, setAlt] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copy, setCopy] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)
  const refresh = () => setRevision(n => n + 1)
  const load = (last?: Comment) => rpc<FeedPage>('get_elsewhere_feed', {
    p_post: postId, p_before: last?.created_at ?? null, p_before_id: last?.id ?? null,
  })

  useEffect(() => {
    let active = true
    void load().then(next => { if (active) setPage(next) }, cause => { if (active) setError(errorText(cause)) })
    return () => { active = false }
  }, [postId, revision])

  async function action(run: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try { await run() } catch (cause) { setError(errorText(cause)) }
    finally { setBusy(false) }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!body.trim() || (photo && !alt.trim())) return
    void action(async () => {
      if (postId) await rpc('comment_elsewhere_feed', { p_post: postId, p_body: body })
      else {
        let path: string | null = null
        if (photo && cloud) {
          const ext = PHOTOS[photo.type as keyof typeof PHOTOS]
          if (!ext || photo.size > 3145728) throw new Error('Choose a PNG, JPEG, WebP, or GIF under 3 MB.')
          path = account + '/' + crypto.randomUUID() + '.' + ext
          const { error } = await cloud.storage.from(BUCKET).upload(path, photo, { contentType: photo.type })
          if (error) throw new Error(error.message)
        }
        await rpc('publish_elsewhere_feed_post', { p_body: body, p_photo: path, p_alt: photo ? alt : null })
      }
      setBody('')
      setPhoto(null)
      setAlt('')
      refresh()
    })
  }

  function changeReaction(post: Post, reaction: Reaction) {
    void action(async () => {
      const next = await rpc<Post>('react_elsewhere_feed', { p_post: post.id, p_reaction: post.my_reaction === reaction ? null : reaction })
      setPage(current => current && { ...current,
        post: current.post?.id === next.id ? next : current.post,
        items: current.items.map(item => item.id === next.id ? next : item),
      })
    })
  }

  function remove(post: Comment) {
    if (!window.confirm('Remove this from the Feed?')) return
    void action(async () => {
      await rpc('remove_elsewhere_community_post', { p_id: post.id })
      if (post.id === postId) location.href = onlineHref('feed')
      else refresh()
    })
  }

  function byline(post: Comment) {
    return <header className="ew-feed-byline">
      <span className="ew-feed-initial" aria-hidden="true">{[...post.display_name][0]?.toUpperCase()}</span>
      <div><a href={'https://elsewhereos.online/profile.html?u=' + encodeURIComponent(post.handle)}>{post.display_name}</a>
        <small><time dateTime={post.created_at}>{when(post.created_at)}</time></small></div>
      {post.mine && <button type="button" className="ew-feed-remove" disabled={busy} onClick={() => remove(post)}>Remove</button>}
    </header>
  }

  function postCard(post: Post) {
    const href = onlineHref('feed', post.id)
    return <article className="ew-online-card ew-feed-post" key={post.id}>
      {byline(post)}<p className="ew-online-body">{post.body}</p>
      {post.photo_path && <FeedPhoto path={post.photo_path} alt={post.photo_alt || ''} />}
      <div className="ew-feed-actions">
        {(Object.keys(REACTIONS) as Reaction[]).map(reaction => <button type="button" key={reaction} disabled={busy}
          aria-pressed={post.my_reaction === reaction} onClick={() => changeReaction(post, reaction)}>
          {REACTIONS[reaction]}{post.reactions[reaction] ? ' · ' + post.reactions[reaction] : ''}
        </button>)}
        <a href={postId ? '#feed-comments' : href}>{post.comments ? post.comments + (post.comments === 1 ? ' comment' : ' comments') : 'Comment'}</a>
        <button type="button" disabled={busy} onClick={() => void action(async () => {
          await navigator.clipboard.writeText(new URL(href, location.href).href)
          setCopy(post.id)
        })}>{copy === post.id ? 'Link copied' : 'Share'}</button>
      </div>
    </article>
  }

  return <div className="ew-feed">
    {postId && <p><a href={onlineHref('feed')}>Back to Feed</a></p>}
    {error && <p className="ew-online-note" role="alert">{error}</p>}
    {!page && !error && <p className="ew-online-note" role="status">Loading…</p>}
    {page?.missing && <p className="ew-online-note">This post is unavailable.</p>}
    {page?.post && postCard(page.post)}
    {page && !page.missing && <>
      <section className="ew-online-card" id={postId ? 'feed-comments' : undefined}>
        <h2>{postId ? 'Leave a comment' : 'Share an update'}</h2>
        <form onSubmit={submit}><fieldset disabled={busy}>
          <label>{postId ? 'Comment' : 'What’s on your mind?'}<textarea required rows={3} maxLength={2000} value={body}
            onChange={event => setBody(event.target.value)} /></label>
          {!postId && <label>Photo <small>Optional · up to 3 MB</small><input type="file" accept={Object.keys(PHOTOS).join(',')}
            onChange={event => setPhoto(event.target.files?.[0] ?? null)} key={photo ? 'selected' : 'empty'} /></label>}
          {photo && <><small>{photo.name}</small><label>Photo description<input required maxLength={180} value={alt}
            onChange={event => setAlt(event.target.value)} /></label></>}
          <div className="ew-online-actions"><button type="submit" className="ew-online-primary">{postId ? 'Comment' : 'Post update'}</button></div>
        </fieldset></form>
      </section>
      <h2>{postId ? 'Comments' : 'Latest updates'}</h2>
      {!page.items.length && <p className="ew-online-note">{postId ? 'No comments yet.' : 'No updates yet.'}</p>}
      {page.items.map(post => 'reactions' in post ? postCard(post) : <article className="ew-online-card ew-feed-post" key={post.id}>
        {byline(post)}<p className="ew-online-body">{post.body}</p>
      </article>)}
      {page.more && <button type="button" disabled={busy} onClick={() => void action(async () => {
        const next = await load(page.items.at(-1))
        setPage({ ...page, items: [...page.items, ...next.items], more: next.more })
      })}>Load older</button>}
    </>}
  </div>
}

function FeedPhoto({ path, alt }: { path: string; alt: string }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let active = true
    void cloud?.storage.from(BUCKET).createSignedUrl(path, 1200).then(({ data }) => { if (active) setUrl(data?.signedUrl ?? null) })
    return () => { active = false }
  }, [path])
  return url ? <img className="ew-online-image" src={url} alt={alt} loading="lazy" referrerPolicy="no-referrer" /> : null
}
