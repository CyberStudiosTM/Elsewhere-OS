import { useEffect, useState } from 'react'
import Avatar from './Avatar'
import { SignInCard, Win } from './SocialShell'
import { useSocial } from './socialContext'
import { errorText, noticeHref, noticeText, postHref, profileHref, social, timeAgo, topicHref, type Notice, type Report } from './socialApi'

const TALK = ['comment', 'reply', 'mention', 'wall', 'forum_reply', 'ask', 'answer']

export default function NotificationsPage() {
  const { me, status, refreshMe } = useSocial()
  const [tab, setTab] = useState<'alerts' | 'reports'>(new URLSearchParams(location.search).get('notifications') === 'reports' ? 'reports' : 'alerts')
  const [items, setItems] = useState<Notice[] | null>(null)
  const [more, setMore] = useState(false)
  const [error, setError] = useState('')
  const myId = me?.id
  useEffect(() => {
    if (!myId) return
    let alive = true
    void social.notices().then(async page => {
      if (!alive) return
      setItems(page.items); setMore(page.more)
      if (page.unread) { await social.markRead().catch(() => {}); refreshMe() }
    }, cause => { if (alive) setError(errorText(cause)) })
    return () => { alive = false }
  }, [myId, refreshMe])
  if (!me) return <SignInCard status={status} />
  return <>
    {me.moderator && <div className="ews-chips" role="tablist">
      <button type="button" role="tab" className="ews-chip" aria-selected={tab === 'alerts'} onClick={() => setTab('alerts')}>💌 Alerts</button>
      <button type="button" role="tab" className="ews-chip" aria-selected={tab === 'reports'} onClick={() => setTab('reports')}>🛡 Reports{me.open_reports > 0 && ` (${me.open_reports})`}</button>
    </div>}
    {tab === 'reports' && me.moderator ? <Reports onChange={refreshMe} /> : <Win title="💌 notifications" bodyClass="ews-notices">
      {error && <p role="alert">{error}</p>}
      {!items && !error && <p className="ews-muted" role="status">Loading…</p>}
      {items && !items.length && <p className="ews-muted">Nothing yet. When people react, comment, reply, mention you or sign your guestbook, it shows up here.</p>}
      {items?.map(n => <a key={n.id} className={'ews-notice' + (n.read ? '' : ' ews-unread')} href={noticeHref(n, me.handle)}>
        {n.kind === 'ask' && n.handle === me.handle ? <span className="ews-av ews-anon" style={{ width: 38, height: 38 }} aria-hidden="true">?</span> : <Avatar person={n} size={38} />}
        <span><b>{n.kind === 'ask' && n.handle === me.handle ? 'Someone' : n.display_name}</b> {noticeText(n)}
          {(() => { const said = TALK.includes(n.kind) || (n.kind === 'repost' && n.detail) ? n.detail : n.snippet; return said ? <span className="ews-snippet">“{said}”</span> : null })()}
          <small>{timeAgo(n.created_at)}</small></span>
      </a>)}
      {more && items && <button type="button" className="ews-btn ews-wide" onClick={() => void social.notices(items.at(-1)).then(page => {
        setItems([...items, ...page.items]); setMore(page.more)
      }, cause => setError(errorText(cause)))}>older</button>}
    </Win>}
  </>
}

function Reports({ onChange }: { onChange: () => void }) {
  const [reports, setReports] = useState<Report[] | null>(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    let alive = true
    void social.reports().then(next => { if (alive) setReports(next) }, cause => { if (alive) setError(errorText(cause)) })
    return () => { alive = false }
  }, [revision])
  const act = (task: Promise<void>) => void task.then(() => { setRevision(n => n + 1); onChange() }, cause => setError(errorText(cause)))
  const link = (r: Report) => r.kind === 'feed' ? postHref(r.post) : r.kind === 'topic' ? topicHref(r.post) : r.parent ? postHref(r.parent) : '#'
  return <Win title="🛡 reported posts">
    {error && <p role="alert">{error}</p>}
    {!reports && !error && <p className="ews-muted">Loading…</p>}
    {reports && !reports.length && <p className="ews-muted">No open reports. ✦</p>}
    {reports?.map(r => <div className="ews-report" key={r.post}>
      <p><a href={profileHref(r.handle)}><b>{r.display_name}</b></a> <small>@{r.handle} · {timeAgo(r.created_at)} · {r.kind === 'reply' ? 'comment' : r.kind === 'topic' ? 'forum thread' : 'post'}</small></p>
      {r.title && <p><b>{r.title}</b></p>}
      <p className="ews-text">{r.body || '(photo or repost)'}</p>
      <p className="ews-muted">{r.reports} {r.reports === 1 ? 'report' : 'reports'}: {r.reasons.map((x, i) => <span key={i} className="ews-snippet">“{x}”</span>)}</p>
      <div className="ews-tools">
        <a className="ews-btn" href={link(r)}>Open</a>
        <button type="button" className="ews-btn" onClick={() => act(social.dismissReports(r.post))}>Keep it</button>
        <button type="button" className="ews-btn ews-danger" onClick={() => { if (window.confirm('Remove this for everyone?')) act(social.remove(r.post)) }}>Remove</button>
      </div>
    </div>)}
  </Win>
}
