import FeedPage, { PostPage } from './FeedPage'
import NotificationsPage from './NotificationsPage'
import CommunitiesPage from './CommunitiesPage'
import ProfilePage from './ProfilePage'
import SocialShell from './SocialShell'
import { DiscoverPage } from './HomeExtras'
import { useSocial } from './socialContext'

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const HANDLE = /^[a-z0-9_.]{3,30}$/

/** Elsewhere Web social pages: ?feed (home / post / #tag / explore), ?notifications, ?people=<handle>. */
export default function SocialApp() {
  const params = new URLSearchParams(location.search)
  // Old Forums links: boards and threads now live in Communities.
  if (params.has('forums')) {
    const value = params.get('forums') || ''
    params.delete('forums')
    if (UUID.test(value)) { params.set('communities', ''); params.set('post', value) } else params.set('communities', value)
    history.replaceState(null, '', '?' + params)
  }
  if (params.has('communities')) return <SocialShell page="communities" rail={false}><CommunitiesPage key={location.search} /></SocialShell>
  if (params.has('discover')) return <SocialShell page="discover"><DiscoverPage /></SocialShell>
  if (params.has('notifications')) return <SocialShell page="notifications"><NotificationsPage /></SocialShell>
  if (params.has('people')) {
    const handle = (params.get('people') || '').trim().replace(/^@/, '').toLowerCase()
    return <SocialShell page="people" rail={false} slim><ProfileRoute handle={handle} /></SocialShell>
  }
  const post = params.get('feed') || ''
  if (post) return <SocialShell page="home">{UUID.test(post) ? <PostPage id={post} /> : <Missing />}</SocialShell>
  const explore = params.get('scope') === 'everything'
  return <SocialShell page={explore ? 'explore' : 'home'}><FeedPage key={explore ? 'explore' : 'home'} explore={explore} /></SocialShell>
}

function ProfileRoute({ handle }: { handle: string }) {
  const { me } = useSocial()
  const mine = me && (!handle || handle === me.handle)
  if (handle && !HANDLE.test(handle)) return <Missing />
  if (!handle && !me) return <ProfilePage handle="" />
  return <ProfilePage key={handle || me?.handle || ''} handle={mine ? me!.handle : handle} />
}

function Missing() {
  return <section className="ews-win"><div className="ews-bar">hmm</div><div className="ews-body"><p>This page isn’t available.</p></div></section>
}
