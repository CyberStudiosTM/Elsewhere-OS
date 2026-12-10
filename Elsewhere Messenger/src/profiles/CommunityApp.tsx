import { useEffect, useState, type FormEvent } from 'react'
import { cloud } from '../services/connectedClient'
import OnlineShell, { messengerHref, onlineHref } from './OnlineShell'

const BOARDS = { general: 'General', showcase: 'Show & Tell', help: 'Help' } as const
type Board = keyof typeof BOARDS
type Post = { id: string; title: string | null; body: string; board: Board | null; created_at: string; handle: string; display_name: string; mine: boolean }
type Page = { topic?: Post; items: Post[]; more: boolean; missing?: boolean }
const isBoard = (value: string): value is Board => Object.hasOwn(BOARDS, value)
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Please try again.'
const when = (stamp: string) => new Date(stamp).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  if (!cloud) throw new Error('Elsewhere Accounts are unavailable.')
  const { data, error } = await cloud.rpc(name, args)
  if (error) throw new Error(error.code === 'PGRST202' ? 'This part of Elsewhere is coming soon.' : error.message)
  return data as T
}

export default function CommunityApp({ section }: { section: 'feed' | 'forums' }) {
  const value = new URLSearchParams(location.search).get(section) || ''
  const board = section === 'forums' && isBoard(value) ? value : null
  const topic = section === 'forums' && uuid.test(value) ? value : null
  const invalid = section === 'forums' && Boolean(value && !board && !topic)
  const kind = section === 'feed' ? 'feed' : topic ? 'reply' : 'topic'
  const [account, setAccount] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    if (!cloud) { setAccount(null); return }
    const { data } = cloud.auth.onAuthStateChange((_event, session) => setAccount(session?.user.id ?? null))
    return () => data.subscription.unsubscribe()
  }, [])
  const heading = section === 'feed' ? 'Community Feed' : 'Elsewhere Forums'
  return <OnlineShell section={section} title={heading} subtitle={section === 'feed' ? 'Updates from around Elsewhere.' : 'Start a thread and keep the conversation going.'}>
    {account === undefined ? <p className="ew-online-note" role="status">Opening {heading}…</p>
      : account === null ? <div className="ew-online-signin"><p>Sign in to read and post.</p><a className="ew-online-primary" href={messengerHref}>Sign in</a></div>
      : invalid ? <p className="ew-online-note">This board or thread is unavailable. <a href={onlineHref('forums')}>Back to forums</a></p>
      : <BoardView key={account} kind={kind} board={board} topic={topic} />}
  </OnlineShell>
}

function BoardView({ kind, board, topic }: { kind: 'feed' | 'topic' | 'reply'; board: Board | null; topic: string | null }) {
  const [page, setPage] = useState<Page | null>(null)
  const [error, setError] = useState('')
  const [generation, setGeneration] = useState(0)
  const [busy, setBusy] = useState(false)
  const [body, setBody] = useState('')
  const [title, setTitle] = useState('')
  const [chosen, setChosen] = useState<Board>(board || 'general')
  const refresh = () => setGeneration(n => n + 1)
  const load = (last?: Post) => rpc<Page>('get_elsewhere_community', {
    p_kind: kind, p_board: board, p_topic: topic, p_before: last?.created_at ?? null, p_before_id: last?.id ?? null,
  })

  useEffect(() => {
    let current = true
    void load().then(next => { if (current) setPage(next) }, cause => { if (current) setError(message(cause)) })
    return () => { current = false }
    // The route is fixed for this mounted document; reload after every successful write.
  }, [generation, kind, board, topic])

  async function action(run: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try { await run() } catch (cause) { setError(message(cause)) }
    finally { setBusy(false) }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!body.trim() || (kind === 'topic' && !title.trim())) return
    void action(async () => {
      const id = await rpc<string>('post_elsewhere_community', {
        p_kind: kind, p_body: body, p_title: kind === 'topic' ? title : null,
        p_board: kind === 'topic' ? chosen : null, p_topic: topic,
      })
      if (kind === 'topic') { location.href = onlineHref('forums', id); return }
      setBody('')
      refresh()
    })
  }

  const remove = (post: Post) => {
    if (!window.confirm(post.id === topic ? 'Remove your thread and take its replies offline?' : 'Remove your post?')) return
    void action(async () => {
      await rpc('remove_elsewhere_community_post', { p_id: post.id })
      if (post.id === topic) location.href = onlineHref('forums')
      else refresh()
    })
  }
  const card = (post: Post) => <><div className="ew-online-actions">
    <a href={'https://elsewhereos.online/profile.html?u=' + encodeURIComponent(post.handle)}>{post.display_name}</a>
    <small>@{post.handle}</small><small><time dateTime={post.created_at}>{when(post.created_at)}</time></small>
    {post.mine && <button type="button" disabled={busy} onClick={() => remove(post)}>Remove</button>}
  </div><p className="ew-online-body">{post.body}</p></>

  return <>
    {error && <p className="ew-online-note" role="alert">{error}</p>}
    {kind === 'topic' && <nav className="ew-online-card" aria-label="Forum boards">
      <a href={onlineHref('forums')} aria-current={board === null ? 'page' : undefined}>All boards</a>
      {(Object.keys(BOARDS) as Board[]).map(key => <a key={key} href={onlineHref('forums', key)} aria-current={board === key ? 'page' : undefined}>{BOARDS[key]}</a>)}
    </nav>}
    {kind === 'reply' && <p><a href={onlineHref('forums', page?.topic?.board || '')}>Back to forums</a></p>}
    {page?.missing && <p className="ew-online-note">This thread is unavailable.</p>}
    {page?.topic && <article className="ew-online-card"><h2>{page.topic.title}</h2>{card(page.topic)}</article>}
    {page && !page.missing && <section className="ew-online-card">
      <h2>{kind === 'topic' ? 'Start a thread' : kind === 'reply' ? 'Write a reply' : 'Share an update'}</h2>
      <form onSubmit={submit}><fieldset disabled={busy}>
        {kind === 'topic' && <>
          <label>Board<select value={chosen} onChange={event => setChosen(event.target.value as Board)}>
            {(Object.keys(BOARDS) as Board[]).map(key => <option key={key} value={key}>{BOARDS[key]}</option>)}
          </select></label>
          <label>Title<input required maxLength={120} value={title} onChange={event => setTitle(event.target.value)} /></label>
        </>}
        <label>{kind === 'reply' ? 'Reply' : 'Post'}<textarea required rows={4} maxLength={kind === 'feed' ? 2000 : 8000}
          value={body} onChange={event => setBody(event.target.value)} /></label>
        <div className="ew-online-actions"><button className="ew-online-primary" type="submit">Post {kind === 'reply' ? 'reply' : kind === 'topic' ? 'thread' : 'update'}</button></div>
      </fieldset></form>
    </section>}
    {page && !page.missing && <section className="ew-online-card">
      <h2>{kind === 'topic' ? (board ? BOARDS[board] : 'Latest threads') : kind === 'reply' ? 'Replies' : 'Latest updates'}</h2>
      {!page.items.length && <p>{kind === 'topic' ? 'No threads here yet.' : kind === 'reply' ? 'No replies yet.' : 'No updates yet.'}</p>}
      <ul className="ew-online-list">{page.items.map(post => <li key={post.id}>
        {kind === 'topic' && <h3><a href={onlineHref('forums', post.id)}>{post.title}</a>{post.board && <small> · {BOARDS[post.board]}</small>}</h3>}
        {card(post)}
      </li>)}</ul>
      {page.more && <button type="button" disabled={busy} onClick={() => void action(async () => {
        const next = await load(page.items.at(-1))
        setPage({ ...page, items: [...page.items, ...next.items], more: next.more })
      })}>Load older</button>}
    </section>}
    {!page && !error && <p className="ew-online-note" role="status">Loading…</p>}
  </>
}
