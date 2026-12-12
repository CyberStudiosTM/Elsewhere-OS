import { isTauri } from '@tauri-apps/api/core'
import { socialClient } from '../services/socialClient'

// ---------- Links ----------
// Web: elsewhereos.online/app/community.html?… · Desktop app: the "elsewhere-social" window (index.html?…).
// In the app, "#elsewhere:…" links are handled by SocialShell (focus Messenger, open brb.exe, edit profile).
export const inApp = isTauri()
const SITE = 'https://elsewhereos.online'
const devPage = () => typeof location === 'undefined' ? '/' : location.pathname
const webDev = import.meta.env.DEV && !inApp
export const messengerHref = inApp ? '#elsewhere:messenger' : webDev ? devPage() + '?web=1' : import.meta.env.BASE_URL
export const butterflySrc = inApp ? '/approved/classic-extracts/butterfly-title.png' : import.meta.env.DEV ? '/web-home/elsewhere-accounts/butterfly.png' : '/elsewhere-accounts/butterfly.png'
export const wallpaperSrc = import.meta.env.BASE_URL + 'elsewhere-desktop.webp'
export const brbHref = inApp ? '#elsewhere:brb' : import.meta.env.DEV ? '/?brb.exe' : '/brb/'
export const siteHref = (path: string) => (inApp ? SITE : '') + path
export const fullProfileHref = (handle: string) => siteHref('/profile.html?u=' + encodeURIComponent(handle))
export const editProfileHref = inApp ? '#elsewhere:edit-profile' : webDev ? devPage() + '?web=1&profile=me&edit=1' : import.meta.env.BASE_URL + '?profile=me&edit=1'

export type Section = 'journal' | 'feed' | 'forums' | 'notifications' | 'people' | 'communities' | 'discover'
export function onlineHref(section: Section, value = '', extra: Record<string, string> = {}) {
  const query = new URLSearchParams({ [section]: value, ...extra })
  if (webDev) query.set('web', '1')
  return (inApp || import.meta.env.DEV ? '' : import.meta.env.BASE_URL + 'community.html') + '?' + query
}
export const profileHref = (handle: string) => onlineHref('people', handle)
export const tagHref = (tag: string) => onlineHref('feed', '', { tag: tag.toLowerCase() })
export const postHref = (id: string) => onlineHref('feed', id)
export const communityHref = (slug = '') => onlineHref('communities', slug)
export const topicHref = (id: string, slug = '') => onlineHref('communities', slug, { post: id })

// ---------- Types ----------
export type Reaction = 'love' | 'sparkle' | 'like'
export const REACTIONS: Record<Reaction, { label: string; icon: string }> = {
  love: { label: 'Love', icon: '♡' }, sparkle: { label: 'Sparkle', icon: '✦' }, like: { label: 'Like', icon: '👍' },
}
export type Person = { handle: string; display_name: string; avatar: string | null }
export type Comment = Person & { id: string; body: string; created_at: string; mine: boolean; reply_to: string | null; can_remove: boolean; replies?: Comment[] }
export type Photo = { path: string; alt: string }
export type Post = Person & {
  id: string; body: string; created_at: string; mine: boolean; mood: string | null; now_playing: string | null
  photos: Photo[]; comments: number; reactions: Partial<Record<Reaction, number>>; my_reaction: Reaction | null
  reposts: number; reposted: boolean; plain_repost: boolean; repost: Post | null; latest: Comment[]; can_remove: boolean
  reblog?: boolean; chain?: ChainLink[]; notes?: number
  journal?: { id: string; title: string; excerpt: string; handle: string; display_name: string; tags: string[] } | null
  ask?: { body: string; anonymous: boolean; handle: string | null; display_name: string | null } | null
}
export type ChainLink = Person & { id: string; body: string; photos: Photo[] }
export type CommunityCard = { slug: string; name: string; description: string; icon: string; color: string; members: number; role: string | null; joined: boolean; posts_week: number }
export type Community = CommunityCard & { rules: string[]; flairs: string[]; banned: boolean; mods?: (Person & { role: string })[]; created_at?: string }
export type Topic = Person & { id: string; title: string; body: string; flair: string | null; pinned: boolean; created_at: string; mine: boolean
  photos: Photo[]; score: number; my_vote: 1 | -1 | null; comments: number; community: Pick<CommunityCard, 'slug' | 'name' | 'icon' | 'color'> | null
  can_remove: boolean; can_pin: boolean }
export type Reply = Person & { id: string; body: string; created_at: string; reply_to: string | null; mine: boolean; score: number; my_vote: 1 | -1 | null; op: boolean; can_remove: boolean }
export type Sort = 'hot' | 'new' | 'top_week' | 'top_all'
export type Ask = { id: string; body: string; answer: string | null; answered_at: string | null; created_at: string; anonymous: boolean
  handle: string | null; display_name: string | null; avatar: string | null; can_delete: boolean }
export type FeedPage = { items: Post[]; more: boolean; post?: Post; missing?: boolean }
export type ThreadPage = { post: Post | null; items: Comment[]; more: boolean; missing?: boolean }
export type AwayInfo = { body: string; style: Record<string, unknown>; away_since: string }
export type Friend = Person & { id: string; away: AwayInfo | null }
export type Trend = { tag: string; posts: number }
export type Me = Person & {
  status: 'ok'; id: string; moderator: boolean; has_page: boolean; unread: number; requests: number
  open_reports: number; friends: Friend[]; trending: Trend[]
}
export type MeResult = Me | { status: 'sign_in' | 'profile_required' }
export type NoticeKind = 'reaction' | 'comment' | 'reply' | 'mention' | 'repost' | 'wall' | 'friend_request' | 'friend_accept' | 'forum_reply' | 'follow' | 'ask' | 'answer' | 'reblog'
export type Notice = Person & {
  id: string; kind: NoticeKind; post: string | null; post_kind: 'feed' | 'topic' | 'reply' | null
  detail: string | null; created_at: string; read: boolean; snippet: string | null
}
export type GuestbookEntry = Person & { id: string; body: string; created_at: string; can_remove: boolean }
export type Friendship = 'self' | 'friends' | 'requested' | 'incoming' | 'none'
export type SocialProfile = {
  status: 'ok'; access: string; locked: boolean; id: string; handle: string; display_name: string; avatar: string | null
  headline: string | null; mood: string | null; status_line: string | null; about: string | null
  music: { title: string | null; artist: string | null; url: string | null } | null
  has_page: boolean; friendship: Friendship; following?: boolean; counts: { friends: number; posts: number; photos: number; followers?: number }
  top_friends: Person[]; guestbook: GuestbookEntry[]; guestbook_mode: string; can_sign: boolean
  journal: { id: string; title: string; excerpt: string; published_at: string; tags: string[] } | null
} | { status: 'missing' }
export type Report = { post: string; kind: string; parent: string | null; title: string | null; body: string; created_at: string; handle: string; display_name: string; reports: number; reasons: string[] }

// ---------- Calls ----------
export const errorText = (error: unknown) => error instanceof Error ? error.message : 'Please try again.'
/** Dev only: the layout harness (?social-harness) answers calls with sample data. */
export const devMock = () => import.meta.env.DEV ? (globalThis as { __ewsMock?: (name: string, args: Record<string, unknown>) => unknown }).__ewsMock : undefined
export async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const mock = devMock()
  if (mock) return mock(name, args) as T
  const db = socialClient()
  if (!db) throw new Error('Elsewhere Accounts are unavailable.')
  const { data, error } = await db.rpc(name, args)
  if (error) throw new Error(error.code === 'PGRST202' ? 'The new Elsewhere social side is almost ready. Check back soon.' : error.message)
  return data as T
}
type Cursor = { created_at: string; id: string } | undefined
const page = (last: Cursor) => ({ p_before: last?.created_at ?? null, p_before_id: last?.id ?? null })

/** What used to be the separate Elsewhere Home hub, now folded into the Home feed (supabase/14_profile_home.sql). */
export type HomeExtras = {
  bulletins: { id: string; body: string; created_at: string; handle: string; display_name: string }[]
  guestbook: { id: string; body: string; created_at: string; handle: string; display_name: string }[]
  saved: { handle: string; display_name: string }[]
  requests: number; views: number; discoverable: boolean; tags: string[]; more: boolean
}
export type Ring = { id: string; name: string; about: string; mine: boolean; status: 'pending' | 'member'; members: number; pending: string[] }
export type RingNav = { status: 'ok' | 'missing'; name?: string; members?: number; prev?: string; next?: string; random?: string }

export type Scope = 'friends' | 'following' | 'everything' | 'person' | 'tag' | 'photos'
export const social = {
  me: () => rpc<MeResult>('get_elsewhere_social_me'),
  feed: (scope: Scope, opts: { tag?: string; handle?: string } = {}, last?: Cursor) =>
    rpc<FeedPage>('get_elsewhere_social_feed', { p_scope: scope, p_tag: opts.tag ?? null, p_handle: opts.handle ?? null, ...page(last) }),
  thread: (post: string, last?: Cursor) => rpc<ThreadPage>('get_elsewhere_social_feed', { p_post: post, ...page(last) }),
  publish: (input: { body: string; photos?: string[]; alts?: string[]; mood?: string; nowPlaying?: string; repostOf?: string }) =>
    rpc<string | null>('publish_elsewhere_social_post', {
      p_body: input.body, p_photos: input.photos ?? [], p_alts: input.alts ?? [], p_mood: input.mood || null,
      p_now_playing: input.nowPlaying || null, p_repost_of: input.repostOf ?? null,
    }),
  comment: (post: string, body: string, replyTo?: string) => rpc<Comment>('comment_elsewhere_social', { p_post: post, p_body: body, p_reply_to: replyTo ?? null }),
  react: (post: string, reaction: Reaction | null) => rpc<Post>('react_elsewhere_social', { p_post: post, p_reaction: reaction }),
  remove: (id: string) => rpc<void>('remove_elsewhere_community_post', { p_id: id }),
  report: (post: string, reason: string) => rpc<void>('report_elsewhere_post', { p_post: post, p_reason: reason }),
  profile: (handle: string) => rpc<SocialProfile>('get_elsewhere_social_profile', { p_handle: handle }),
  notices: (last?: Cursor) => rpc<{ items: Notice[]; more: boolean; unread: number }>('get_elsewhere_notifications', page(last)),
  markRead: () => rpc<void>('mark_elsewhere_notifications_read'),
  reports: () => rpc<Report[]>('get_elsewhere_post_reports'),
  dismissReports: (post: string) => rpc<void>('dismiss_elsewhere_post_reports', { p_post: post }),
  signGuestbook: (handle: string, body: string) => rpc<string>('sign_elsewhere_guestbook', { target_handle: handle, body }),
  removeGuestbookEntry: (entry: string) => rpc<void>('remove_elsewhere_guestbook_entry', { entry }),
  requestFriend: (person: string) => rpc<void>('request_elsewhere_friend', { person }),
  communities: (query = '', mine = false) => rpc<CommunityCard[]>('list_elsewhere_communities', { p_query: query || null, p_mine: mine }),
  community: (slug: string, sort: Sort, offset = 0) => rpc<{ community: Community; items: Topic[]; more: boolean; missing?: boolean }>('get_elsewhere_community_page', { p_slug: slug, p_sort: sort, p_offset: offset }),
  topic: (id: string, sort: 'best' | 'new' | 'old' = 'best') => rpc<{ post: Topic; items: Reply[]; community: Community | null; missing?: boolean }>('get_elsewhere_community_thread', { p_post: id, p_sort: sort }),
  createCommunity: (c: { slug: string; name: string; description: string; icon: string; color: string; rules: string[]; flairs: string[] }) =>
    rpc<string>('create_elsewhere_community', { p_slug: c.slug, p_name: c.name, p_description: c.description, p_icon: c.icon, p_color: c.color, p_rules: c.rules, p_flairs: c.flairs }),
  updateCommunity: (c: { slug: string; name: string; description: string; icon: string; color: string; rules: string[]; flairs: string[] }) =>
    rpc<void>('update_elsewhere_community', { p_slug: c.slug, p_name: c.name, p_description: c.description, p_icon: c.icon, p_color: c.color, p_rules: c.rules, p_flairs: c.flairs }),
  join: (slug: string, join: boolean) => rpc<CommunityCard>('join_elsewhere_community', { p_slug: slug, p_join: join }),
  postTopic: (slug: string, t: { title: string; body: string; flair: string | null; photos: string[]; alts: string[] }) =>
    rpc<string>('post_elsewhere_community_topic', { p_slug: slug, p_title: t.title, p_body: t.body, p_flair: t.flair, p_photos: t.photos, p_alts: t.alts }),
  replyTopic: (post: string, body: string, replyTo?: string) => rpc<string>('reply_elsewhere_community', { p_post: post, p_body: body, p_reply_to: replyTo ?? null }),
  vote: (post: string, value: -1 | 0 | 1) => rpc<{ score: number; my_vote: 1 | -1 | null }>('vote_elsewhere_community', { p_post: post, p_value: value }),
  pin: (post: string, pin: boolean) => rpc<void>('pin_elsewhere_community_post', { p_post: post, p_pin: pin }),
  setRole: (slug: string, handle: string, role: 'member' | 'mod' | 'owner') => rpc<void>('set_elsewhere_community_role', { p_slug: slug, p_handle: handle, p_role: role }),
  ban: (slug: string, handle: string, ban: boolean) => rpc<void>('ban_elsewhere_community', { p_slug: slug, p_handle: handle, p_ban: ban }),
  share: (body: string, opts: { reblogOf?: string; journal?: string }) => rpc<string>('share_elsewhere_post', { p_body: body, p_reblog_of: opts.reblogOf ?? null, p_journal: opts.journal ?? null }),
  follow: (handle: string, follow: boolean) => rpc<boolean>('follow_elsewhere_person', { p_handle: handle, p_follow: follow }),
  ask: (handle: string, body: string, anonymous: boolean) => rpc<void>('ask_elsewhere', { p_handle: handle, p_body: body, p_anonymous: anonymous }),
  asks: (handle: string) => rpc<{ items: Ask[]; can_ask: boolean; mine: boolean; missing?: boolean }>('get_elsewhere_asks', { p_handle: handle }),
  answer: (id: string, answer: string, share: boolean) => rpc<string | null>('answer_elsewhere_ask', { p_id: id, p_answer: answer, p_share: share }),
  deleteAsk: (id: string) => rpc<void>('delete_elsewhere_ask', { p_id: id }),
  reportAccount: (person: string, explanation: string) => rpc<void>('report_elsewhere_account', { person, explanation }),
  answerFriend: (person: string, accept: boolean) => rpc<void>('answer_elsewhere_friend', { person, accept_request: accept }),
  // ---- Home extras: bulletins, guestbook, saved profiles, stats, Discover, webrings
  home: (before?: string) => rpc<HomeExtras>('get_elsewhere_home', before ? { before } : {}),
  saveProfile: (handle: string, keep: boolean) => rpc<void>('set_elsewhere_profile_saved', { target_handle: handle, keep }),
  searchProfiles: (query: string, tag = '') => rpc<{ handle: string; display_name: string; tags: string[] }[]>('search_elsewhere_profiles', { query, tag: tag || null }),
  randomProfile: () => rpc<string | null>('random_elsewhere_profile'),
  setDiscovery: (discoverable: boolean, tags: string[]) => rpc<void>('set_elsewhere_profile_discovery', { discoverable, tags }),
  rings: () => rpc<Ring[]>('my_elsewhere_webrings'),
  ringNav: (id: string, from: string) => rpc<RingNav>('elsewhere_webring_nav', { ring_id: id, from_handle: from }),
  createRing: (name: string, about: string) => rpc<string>('create_elsewhere_webring', { ring_name: name, ring_about: about }),
  joinRing: (id: string) => rpc<string>('join_elsewhere_webring', { ring_id: id }),
  leaveRing: (id: string) => rpc<void>('leave_elsewhere_webring', { ring_id: id }),
  manageRing: (id: string, handle: string, approve: boolean) => rpc<void>('manage_elsewhere_webring', { ring_id: id, member_handle: handle, approve }),
}

// ---------- Photos (private bucket, signed links) ----------
export const PHOTO_BUCKET = 'elsewhere-feed-photos'
export const PHOTO_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' } as const
const signed = new Map<string, Promise<string | null>>()
export function photoUrl(path: string) {
  if (devMock()) return Promise.resolve(path)
  let found = signed.get(path)
  if (!found) {
    const db = socialClient()
    found = db ? db.storage.from(PHOTO_BUCKET).createSignedUrl(path, 3600).then(({ data }) => data?.signedUrl ?? null, () => null) : Promise.resolve(null)
    signed.set(path, found)
    window.setTimeout(() => signed.delete(path), 50 * 60 * 1000)
  }
  return found
}
export async function uploadPhoto(account: string, file: File) {
  const ext = PHOTO_TYPES[file.type as keyof typeof PHOTO_TYPES]
  if (!ext || file.size > 3145728) throw new Error('Choose a PNG, JPEG, WebP or GIF under 3 MB.')
  const db = socialClient()
  if (!db) throw new Error('Elsewhere Accounts are unavailable.')
  const path = account + '/' + crypto.randomUUID() + '.' + ext
  const { error } = await db.storage.from(PHOTO_BUCKET).upload(path, file, { contentType: file.type })
  if (error) throw new Error(error.message)
  return path
}

// ---------- Text ----------
export type Piece = { kind: 'text' | 'tag' | 'mention' | 'link'; text: string; value: string }
const TOKEN = /(https?:\/\/[^\s<>"']+[^\s<>"'.,!?)\]])|(^|[^A-Za-z0-9_])#([A-Za-z0-9_]{2,40})|(^|[^A-Za-z0-9_.@])@([a-z0-9_.]{3,30})/gi
/** Splits post text into plain text, #tags, @mentions and web links (same rules the server uses). */
export function pieces(body: string): Piece[] {
  const out: Piece[] = []
  let at = 0
  const push = (kind: Piece['kind'], text: string, value = text) => {
    if (!text) return
    const last = out.at(-1)
    if (kind === 'text' && last?.kind === 'text') { last.text += text; last.value = last.text } else out.push({ kind, text, value })
  }
  for (const m of body.matchAll(TOKEN)) {
    const start = m.index ?? 0
    push('text', body.slice(at, start))
    if (m[1]) push('link', m[1])
    else if (m[3]) { push('text', m[2]); push('tag', '#' + m[3], m[3].toLowerCase()) }
    else if (m[5]) {
      push('text', m[4])
      const handle = m[5].replace(/\.+$/, '')
      if (handle.length >= 3) { push('mention', '@' + handle, handle.toLowerCase()); push('text', m[5].slice(handle.length)) }
      else push('text', '@' + m[5])
    }
    at = start + m[0].length
  }
  push('text', body.slice(at))
  return out
}

export function timeAgo(stamp: string, now = Date.now()) {
  const seconds = Math.max(0, Math.round((now - new Date(stamp).getTime()) / 1000))
  if (seconds < 60) return 'now'
  if (seconds < 3600) return Math.floor(seconds / 60) + 'm'
  if (seconds < 86400) return Math.floor(seconds / 3600) + 'h'
  if (seconds < 7 * 86400) return Math.floor(seconds / 86400) + 'd'
  return new Date(stamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: seconds > 300 * 86400 ? 'numeric' : undefined })
}

const NOTICE_TEXT: Record<NoticeKind, string> = {
  reaction: 'reacted to your post', comment: 'commented on your post', reply: 'replied to your comment',
  mention: 'mentioned you', repost: 'reposted your post', wall: 'signed your guestbook',
  friend_request: 'wants to be friends', friend_accept: 'accepted your friend request', forum_reply: 'replied to your thread',
  follow: 'started following you', ask: 'asked you a question', answer: 'answered your question', reblog: 'reblogged your post',
}
export function noticeText(n: Pick<Notice, 'kind' | 'detail'>) {
  if (n.kind === 'reaction' && n.detail && n.detail in REACTIONS) return `sent ${REACTIONS[n.detail as Reaction].icon} to your post`
  if (n.kind === 'repost' && n.detail) return 'quoted your post'
  if (n.kind === 'reblog' && n.detail === 'journal') return 'shared your journal entry'
  return NOTICE_TEXT[n.kind]
}
export function noticeHref(n: Pick<Notice, 'kind' | 'post' | 'post_kind' | 'handle'>, myHandle: string) {
  if (n.kind === 'friend_request' || n.kind === 'friend_accept') return profileHref(n.handle)
  if (n.kind === 'wall') return onlineHref('people', myHandle, { tab: 'guestbook' })
  if (n.kind === 'ask') return onlineHref('people', myHandle, { tab: 'ask' })
  if (n.kind === 'answer') return profileHref(n.handle) + '&tab=ask'
  if (n.kind === 'follow') return profileHref(n.handle)
  if (n.post && n.post_kind === 'topic') return topicHref(n.post)
  if (n.post) return postHref(n.post)
  return profileHref(n.handle)
}
