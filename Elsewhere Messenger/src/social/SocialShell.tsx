import { useCallback, useEffect, useMemo, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import { openUrl } from '@tauri-apps/plugin-opener'
import { toolbarAction } from '../services/toolbarActions'
import { focusMessenger, watchSocialNavigation } from './socialWindow'
import { useSocialAccount } from '../services/socialClient'
import { useElsewhereLive, useElsewhereLiveHost } from '../services/elsewhereLive'
import { communityHref, devMock, brbHref, butterflySrc, editProfileHref, inApp, siteHref, wallpaperSrc, messengerHref, onlineHref, profileHref, social, tagHref, type CommunityCard, type Me, type MeResult, type Section } from './socialApi'
import Avatar from './Avatar'
import { HomeRailBoxes } from './HomeExtras'
import { ShellContext, type ShellState } from './socialContext'
import './social.css'

export type ShellPage = Section | 'home' | 'explore' | 'profile'
const icon = (name: string) => `/approved/classic-icons/toolbar-${name}.png`

/** The Elsewhere social home: Aero top bar, left nav, page column and buddy rail (one column on phones). */
export default function SocialShell({ page, children, rail = true, slim = false }: { page: ShellPage; children: ReactNode; rail?: boolean; slim?: boolean }) {
  const signedIn = useSocialAccount()
  const account = devMock() ? 'harness' : signedIn
  const [result, setResult] = useState<MeResult | null>(null)
  const [failed, setFailed] = useState(false)
  const [revision, setRevision] = useState(0)
  const refreshMe = useCallback(() => setRevision(n => n + 1), [])

  useEffect(() => {
    if (!account) return
    let alive = true
    void social.me().then(next => { if (alive) { setResult(next); setFailed(false) } }, () => { if (alive) setFailed(true) })
    return () => { alive = false }
  }, [account, revision])
  // Keep the bell fresh while the page is open.
  useEffect(() => {
    if (!account) return
    const tick = () => { if (document.visibilityState === 'visible') refreshMe() }
    const timer = window.setInterval(tick, 90_000)
    window.addEventListener('focus', tick)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', tick) }
  }, [account, refreshMe])

  useEffect(() => watchSocialNavigation(), [])

  const me = account && result?.status === 'ok' ? result : null
  const communities = useCommunities(me)
  const status: ShellState['status'] = account === undefined ? 'loading' : account === null ? 'sign_in' : failed ? 'error' : result ? result.status : 'loading'
  const value = useMemo(() => ({ account, me, status, refreshMe }), [account, me, status, refreshMe])

  return <ShellContext.Provider value={value}>
    {/* Web: listen for friends' online status ourselves (never announcing our own). In the app the main window does it. */}
    {me && !inApp && <LiveListener me={me} />}
    <div className="ews" style={{ backgroundImage: `url("${wallpaperSrc}")` }} onClick={appLinks}>
      <TopBar me={me} signedOut={account === null} />
      <div className={'ews-page' + (me && slim ? ' ews-page-slim' : me && rail ? '' : ' ews-page-norail') + (me ? '' : ' ews-page-solo')}>
        {me && (slim ? <SlimNav me={me} page={page} /> : <LeftNav me={me} page={page} communities={communities} />)}
        <main className="ews-col ews-main" id="ews-main">{children}</main>
        {me && rail && <RightRail me={me} communities={communities} home={page === 'home'} />}
      </div>
      {me && <TabBar me={me} page={page} />}
    </div>
  </ShellContext.Provider>
}

function LiveListener({ me }: { me: Me }) {
  const friendIds = useMemo(() => me.friends.map(f => f.id), [me])
  useElsewhereLiveHost(me.id, friendIds, 'Invisible')
  return null
}

/** Desktop app: Messenger / brb.exe / edit-profile links open the app's own windows; web links open the browser. */
function appLinks(event: MouseEvent) {
  if (!inApp || event.defaultPrevented) return
  const link = (event.target as HTMLElement).closest('a')
  if (!link) return
  const href = link.getAttribute('href') || ''
  const run = (task: () => unknown) => { event.preventDefault(); void Promise.resolve(task()).catch(console.error) }
  if (href === messengerHref) run(focusMessenger)
  else if (href === brbHref) run(() => toolbarAction({ kind: 'brb' }))
  else if (href === editProfileHref) run(() => toolbarAction({ kind: 'profile', edit: true }))
  else if (/^https?:/i.test(link.href) && new URL(link.href).origin !== location.origin) run(() => openUrl(link.href))
}

function TopBar({ me, signedOut }: { me: Me | null; signedOut: boolean }) {
  const [query, setQuery] = useState('')
  function search(event: FormEvent) {
    event.preventDefault()
    const text = query.trim()
    if (!text) return
    if (/^#?[A-Za-z0-9_]{2,40}$/.test(text) && text.startsWith('#')) location.href = tagHref(text.slice(1))
    else if (/^@?[A-Za-z0-9_.]{3,30}$/.test(text)) location.href = profileHref(text.replace(/^@/, '').toLowerCase())
    else location.href = tagHref(text.replace(/[^A-Za-z0-9_]/g, '').slice(0, 40) || 'elsewhere')
  }
  return <header className="ews-top">
    <a className="ews-brand" href={onlineHref('feed')}><img src={butterflySrc} width="30" height="30" alt="" />Elsewhere</a>
    {me && <form className="ews-search" role="search" onSubmit={search}>
      <span aria-hidden="true">🔍</span>
      <input value={query} onChange={e => setQuery(e.target.value)} placeholder="search @people or #tags" aria-label="Search people or tags" maxLength={42} />
    </form>}
    <div className="ews-top-icons">
      {me ? <>
        <a className="ews-ico ews-hide-phone" href={messengerHref} title="Messenger"><img src={icon('mail')} alt="Messenger" /></a>
        <a className="ews-ico" href={onlineHref('notifications')} title="Notifications">
          <img src={icon('winks')} alt="Notifications" />{me.unread > 0 && <b aria-label={`${me.unread} unread`}>{me.unread > 99 ? '99+' : me.unread}</b>}
        </a>
        <a href={profileHref(me.handle)} title="My profile"><Avatar person={me} size={32} className="ews-me" /></a>
      </> : signedOut ? <a className="ews-btn ews-go" href={messengerHref}>Sign in</a> : null}
    </div>
  </header>
}

/** Communities for the nav and rail (empty until the communities update is installed). */
function useCommunities(me: Me | null) {
  const [list, setList] = useState<CommunityCard[] | null>(null)
  const id = me?.id
  useEffect(() => {
    if (!id) return
    let alive = true
    void social.communities().then(next => { if (alive) setList(next) }, () => { if (alive) setList([]) })
    return () => { alive = false }
  }, [id])
  return list
}

function LeftNav({ me, page, communities }: { me: Me; page: ShellPage; communities: CommunityCard[] | null }) {
  const item = (key: ShellPage, href: string, emoji: string, label: string, count = 0) =>
    <a href={href} aria-current={page === key ? 'page' : undefined}><span className="ews-e" aria-hidden="true">{emoji}</span>{label}{count > 0 && <span className="ews-n">{count}</span>}</a>
  return <aside className="ews-col ews-left"><div className="ews-sticky">
    <section className="ews-win"><div className="ews-bar"><img src={butterflySrc} alt="" />Elsewhere</div>
      <nav className="ews-body ews-nav" aria-label="Elsewhere">
        {item('home', onlineHref('feed'), '🏠', 'Home')}
        {item('explore', onlineHref('feed', '', { scope: 'everything' }), '🔭', 'Explore')}
        {item('discover', onlineHref('discover'), '🔍', 'Discover')}
        {item('communities', communityHref(), '🫧', 'Communities')}
        {item('journal', onlineHref('journal'), '📓', 'My Journal')}
        {item('notifications', onlineHref('notifications'), '💌', 'Notifications', me.unread + (me.moderator ? me.open_reports : 0))}
        <a href={messengerHref}><span className="ews-e" aria-hidden="true">💬</span>Messenger</a>
        {item('profile', profileHref(me.handle), '✦', 'My Profile', me.requests)}
        <hr />
        <div className="ews-navh">my communities</div>
        {communities?.filter(c => c.joined).slice(0, 12).map(c => <a key={c.slug} href={communityHref(c.slug)}><span className="ews-e" aria-hidden="true">{c.icon}</span>e/{c.slug}</a>)}
        {communities && !communities.some(c => c.joined) && <a href={communityHref()}><span className="ews-e" aria-hidden="true">✦</span>find communities</a>}
        <hr />
        <a href={brbHref}><span className="ews-e" aria-hidden="true">⏸</span>brb.exe</a>
      </nav></section>
    <p className="ews-foot"><a href={siteHref('/?downloads')}>Downloads</a> · <a href={siteHref('/elsewhere-accounts/terms.html')}>Terms</a> · <a href={siteHref('/elsewhere-accounts/privacy.html')}>Privacy</a><br />made with love in Elsewhere ♡</p>
  </div></aside>
}

/** Profile pages: a slim strip of icons with their titles, so the profile gets the room. */
function SlimNav({ me, page }: { me: Me; page: ShellPage }) {
  const viewing = (new URLSearchParams(location.search).get('people') || '').replace(/^@/, '').toLowerCase()
  const current = page === 'people' && (!viewing || viewing === me.handle) ? 'profile' : page
  const item = (key: ShellPage | null, href: string, emoji: string, label: string, count = 0) =>
    <a href={href} aria-current={key && current === key ? 'page' : undefined} title={label}>
      <span className="ews-slim-e" aria-hidden="true">{emoji}</span><span className="ews-slim-t">{label}</span>
      {count > 0 && <b aria-label={`${count} new`}>{count > 99 ? '99+' : count}</b>}
    </a>
  return <aside className="ews-col ews-left ews-slim"><nav className="ews-sticky ews-slim-nav" aria-label="Elsewhere">
    {item('home', onlineHref('feed'), '🏠', 'Home')}
    {item('explore', onlineHref('feed', '', { scope: 'everything' }), '🔭', 'Explore')}
    {item('discover', onlineHref('discover'), '🔍', 'Discover')}
    {item('communities', communityHref(), '🫧', 'Communities')}
    {item('journal', onlineHref('journal'), '📓', 'Journal')}
    {item('notifications', onlineHref('notifications'), '💌', 'Alerts', me.unread + (me.moderator ? me.open_reports : 0))}
    {item(null, messengerHref, '💬', 'Messenger')}
    <hr />
    {item('profile', profileHref(me.handle), '✦', 'Profile', me.requests)}
    {item(null, brbHref, '⏸', 'brb.exe')}
  </nav></aside>
}

const STATUS_ORDER = { online: 0, away: 1, busy: 2, offline: 3 } as const
function RightRail({ me, communities, home }: { me: Me; communities: CommunityCard[] | null; home: boolean }) {
  const live = useElsewhereLive()
  const buddies = me.friends.map(f => ({ ...f, live: live.status[f.id] ?? 'offline' }))
    .sort((a, b) => STATUS_ORDER[a.live] - STATUS_ORDER[b.live])
  const online = buddies.filter(b => b.live !== 'offline')
  const [showOffline, setShowOffline] = useState(false)
  const shown = showOffline ? buddies : online
  return <aside className="ews-col ews-rail"><div className="ews-sticky">
    <section className="ews-win"><div className="ews-bar"><img src={icon('invite')} alt="" />buddies online ({online.length})</div><div className="ews-body">
      {!me.friends.length && <p className="ews-muted">Add friends to see them here.</p>}
      {shown.map(b => <a className="ews-buddy" key={b.id} href={profileHref(b.handle)}>
        <Avatar person={b} size={30} status={b.live} />
        <span className="ews-buddy-t"><b>{b.display_name}</b><i>{b.away ? '⏸ ' + b.away.body : b.live === 'offline' ? 'offline' : b.live === 'busy' ? 'busy' : b.live === 'away' ? 'away' : 'online'}</i></span>
      </a>)}
      {me.friends.length > online.length && <button type="button" className="ews-link" onClick={() => setShowOffline(v => !v)}>
        {showOffline ? 'hide offline' : `show offline (${me.friends.length - online.length})`}</button>}
      <a className="ews-btn ews-wide" href={messengerHref}><img src={icon('mail')} alt="" />open Messenger</a>
    </div></section>
    {home && <HomeRailBoxes me={me} />}
    {me.trending.length > 0 && <section className="ews-win"><div className="ews-bar">✦ trending in Elsewhere</div><div className="ews-body">
      {me.trending.map(t => <a className="ews-trend" key={t.tag} href={tagHref(t.tag)}><b>#{t.tag}</b><small>{t.posts} {t.posts === 1 ? 'post' : 'posts'}</small></a>)}
    </div></section>}
    {communities && communities.some(c => !c.joined) && <section className="ews-win"><div className="ews-bar">🫧 communities to join</div><div className="ews-body">
      {communities.filter(c => !c.joined).slice(0, 4).map(c => <a className="ews-comm" key={c.slug} href={communityHref(c.slug)}>
        <span className="ews-comm-ic" aria-hidden="true" style={{ background: `linear-gradient(${c.color}88, ${c.color})` }}>{c.icon}</span>
        <span><b>e/{c.slug}</b><small>{c.members} {c.members === 1 ? 'member' : 'members'}</small></span></a>)}
      <a className="ews-btn ews-wide" href={communityHref()}>browse all</a>
    </div></section>}
  </div></aside>
}

function TabBar({ me, page }: { me: Me; page: ShellPage }) {
  const tab = (key: ShellPage | null, href: string, emoji: string, label: string, count = 0) =>
    <a href={href} aria-current={key === page ? 'page' : undefined}><span aria-hidden="true">{emoji}</span>{label}{count > 0 && <b>{count}</b>}</a>
  return <nav className="ews-tabbar" aria-label="Elsewhere">
    {tab('home', onlineHref('feed'), '🏠', 'Home')}
    {tab('communities', communityHref(), '🫧', 'Communities')}
    {tab(null, onlineHref('feed', '', { compose: '1' }), '✎', 'Post')}
    {tab('notifications', onlineHref('notifications'), '💌', 'Alerts', me.unread)}
    {tab('profile', profileHref(me.handle), '✦', 'Me')}
  </nav>
}

/** A titled Aero window inside the page column. */
export function Win({ title, icon: iconSrc, children, className = '', bodyClass = '' }: { title: ReactNode; icon?: string; children: ReactNode; className?: string; bodyClass?: string }) {
  return <section className={'ews-win ' + className}>
    <div className="ews-bar">{iconSrc && <img src={iconSrc} alt="" />}{title}</div>
    <div className={'ews-body ' + bodyClass}>{children}</div>
  </section>
}

/** What signed-out or not-yet-set-up people see on social pages. */
export function SignInCard({ status }: { status: ShellState['status'] }) {
  if (status === 'loading') return <Win title="Elsewhere"><p className="ews-muted" role="status">Opening Elsewhere…</p></Win>
  if (status === 'error') return <Win title="Elsewhere"><p role="alert">Elsewhere couldn’t load. Check your connection and refresh.</p></Win>
  return <Win title="Welcome to Elsewhere" bodyClass="ews-welcome">
    <img src={butterflySrc} width="64" height="64" alt="" />
    <div>
      <h1>{status === 'profile_required' ? 'Pick your @handle first' : 'Sign in to Elsewhere'}</h1>
      <p>{status === 'profile_required' ? 'Finish setting up in Messenger, then come back to post, follow and chat.' : 'Your buddies, posts, away messages and forums, all in one place.'}</p>
      <a className="ews-btn ews-go" href={messengerHref}>{status === 'profile_required' ? 'Open Messenger' : 'Sign in'}</a>
    </div>
  </Win>
}
