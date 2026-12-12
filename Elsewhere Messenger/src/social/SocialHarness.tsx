// Dev only (?social-harness&feed= | &people=<handle> | &notifications): the social pages with sample people, no account.
import SocialApp from './SocialApp'
import type { Comment, Friend, Me, Notice, Post, SocialProfile } from './socialApi'

const pic = (name: string) => '/docs/campaign/social-mock/a/' + name
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
const person = (handle: string, display_name: string, avatar: string | null) => ({ handle, display_name, avatar })
const cyber = person('cyberthreed', 'cyber', pic('pink-mirror.jpg'))
const doll = person('dollfacedemon', 'dollfacedemon', pic('doll2.gif'))
const aero = person('aerogrrl', 'aerogrrl', pic('doll1.gif'))
const witch = person('pixelwitch404', 'pixelwitch404', pic('doll5.gif'))
const mint = person('mintchoco', 'mintchoco', null)

const away = (body: string, skin: string) => ({ body, style: { skin, icon: '🌙', effect: 'none' }, away_since: ago(40) })
const friends: Friend[] = [
  { ...doll, id: 'f1', away: away('gone 2 the mall be back in a million pieces', 'strawberry-letter-club') },
  { ...aero, id: 'f2', away: away('brb, rebuilding my whole page lol', 'luna-blue') },
  { ...witch, id: 'f3', away: null },
  { ...mint, id: 'f4', away: away('busy ✦ do not perceive me', 'chrome-nightmare') },
]
const me: Me = { status: 'ok', id: 'me', ...cyber, moderator: true, has_page: true, unread: 4, requests: 1, open_reports: 1, friends,
  trending: [{ tag: 'beautybehindthebrains', posts: 802 }, { tag: 'elsewhaero', posts: 240 }, { tag: 'oldweb', posts: 55 }] }

const comment = (id: string, who: typeof doll, body: string, minutes: number, reply_to: string | null = null): Comment =>
  ({ id, ...who, body, created_at: ago(minutes), mine: who === cyber, reply_to, can_remove: true })
const base = { mine: false, mood: null, now_playing: null, photos: [], comments: 0, reactions: {}, my_reaction: null, reposts: 0,
  reposted: false, plain_repost: false, repost: null, latest: [], can_remove: true }
const photoPost: Post = { ...base, ...cyber, id: '00000000-0000-4000-8000-000000000001', mine: true, created_at: ago(120),
  body: 'the machine issue is out ♡ 10 pages of me, in my own words. #beautybehindthebrains #y2k thank u @dollfacedemon',
  mood: '🖤 machine-mode', now_playing: 'myspace · yameii',
  photos: [{ path: pic('y2k-mirror.jpg'), alt: 'mirror selfie' }, { path: pic('goth-look.jpg'), alt: 'goth look' }],
  comments: 38, reactions: { love: 180, sparkle: 31, like: 5 }, my_reaction: 'love', reposts: 12,
  latest: [comment('c1', doll, 'the "apex predator" quote is going on my wall FOREVER', 60), comment('c2', cyber, 'lmaooo as it should 🖤', 52, 'c1')] }
const textPost: Post = { ...base, ...witch, id: '00000000-0000-4000-8000-000000000002', created_at: ago(300),
  body: 'rate my profile song from 1 to "i\'m adding you to my top 8" https://elsewhereos.online', reactions: { like: 12 } }
const quotePost: Post = { ...base, ...aero, id: '00000000-0000-4000-8000-000000000003', created_at: ago(180),
  body: 'this is the only social media where my ugly-cute page is the POINT. bring back buddy lists #oldweb', repost: textPost, reactions: { love: 88, sparkle: 31 }, comments: 9 }
const plain: Post = { ...base, ...mint, id: '00000000-0000-4000-8000-000000000004', created_at: ago(30), body: '', plain_repost: true, repost: photoPost }
const fourPics: Post = { ...base, ...doll, id: '00000000-0000-4000-8000-000000000005', created_at: ago(900), body: '',
  photos: ['y2k-club.jpg', 'y2k-speaker.jpg', 'white-floor.jpg', 'y2k-standing.jpg'].map(f => ({ path: pic(f), alt: 'club night' })), reactions: { love: 41 } }
const reblogged: Post = { ...base, ...mint, id: '00000000-0000-4000-8000-000000000006', created_at: ago(45), reblog: true, notes: 1408,
  body: '5. glitter text was a personality and i stand by that #oldweb', reposts: 212, reactions: { love: 900 },
  chain: [{ id: 'x1', ...doll, body: 'things the old internet got right — 1. you picked your friends. 2. your page was YOURS. 3. away messages were poetry.', photos: [] }] }
const journalShare: Post = { ...base, ...aero, id: '00000000-0000-4000-8000-000000000007', created_at: ago(60), body: 'read this!!',
  journal: { id: 'j1', title: 'why i built elsewhere', excerpt: 'i was tired of the feed, everything looks the same now…', handle: 'cyberthreed', display_name: 'cyber', tags: ['oldweb'] } }
const askPost: Post = { ...base, ...cyber, mine: true, id: '00000000-0000-4000-8000-000000000008', created_at: ago(70), body: 'myspace by yameii, on repeat 🎧',
  ask: { body: 'fav song rn?', anonymous: true, handle: null, display_name: null } }
const feed = [reblogged, plain, journalShare, askPost, photoPost, quotePost, textPost, fourPics]
const card = (slug: string, name: string, icon: string, color: string, members: number, joined: boolean, role: string | null = null) =>
  ({ slug, name, description: 'make, share and trade Elsewhere skins ✦', icon, color, members, joined, role, posts_week: 41 })
const communities = [card('skinmakers', 'Skin Makers', '💅', '#d8277c', 22600, true, 'owner'), card('frutigeraero', 'Frutiger Aero', '🌊', '#1a7ad6', 12400, false),
  card('general', 'General', '☕', '#e0a500', 9000, true), card('webtreasures', 'Web Treasures', '🐸', '#4ea623', 8900, false)]
const topic = (id: string, who: typeof doll, title: string, score: number, extra: object = {}) => ({ id, ...who, title, body: 'I picked the skin in brb.exe but the sticker keeps covering my message lol',
  flair: 'Help', pinned: false, created_at: ago(400), mine: false, photos: [], score, my_vote: null, comments: 38, community: { slug: 'skinmakers', name: 'Skin Makers', icon: '💅', color: '#d8277c' },
  can_remove: true, can_pin: true, ...extra })
const topics = [topic('t1', cyber, 'skin contest: make an Elsewhaero device skin, winner gets verified ✦', 1200, { pinned: true, flair: 'Official', body: '' }),
  topic('t2', witch, 'I made a Lollipop FM media player skin from scratch 🍭', 884, { flair: 'Showcase', photos: [{ path: pic('skin-candycall.png'), alt: 'skin' }] }),
  topic('t3', mint, 'how do I make my away card match my skin?', 412)]
const replies = [{ id: 'r1', ...witch, body: 'the gloss on the play button?? teach me your ways', created_at: ago(300), reply_to: null, mine: false, score: 96, my_vote: 1, op: false, can_remove: true },
  { id: 'r2', ...mint, body: 'two gradients + a 1px white inset, that’s the whole secret 🤫', created_at: ago(250), reply_to: 'r1', mine: false, score: 71, my_vote: null, op: true, can_remove: true },
  { id: 'r3', ...aero, body: 'saving this forever', created_at: ago(200), reply_to: 'r2', mine: false, score: 12, my_vote: null, op: false, can_remove: true }]

const notices: Notice[] = [
  { id: 'n1', kind: 'reaction', detail: 'love', post: photoPost.id, post_kind: 'feed', snippet: 'the machine issue is out ♡', read: false, created_at: ago(3), ...doll },
  { id: 'n2', kind: 'comment', detail: 'the gloss on the play button?? teach me', post: photoPost.id, post_kind: 'feed', snippet: null, read: false, created_at: ago(20), ...witch },
  { id: 'n3', kind: 'friend_request', detail: null, post: null, post_kind: null, snippet: null, read: false, created_at: ago(70), ...mint },
  { id: 'n4', kind: 'wall', detail: 'thanks for the add!!! ur page is SO cute', post: null, post_kind: null, snippet: null, read: false, created_at: ago(200), ...aero },
  { id: 'n5', kind: 'forum_reply', detail: 'two gradients + a 1px white inset', post: 'x', post_kind: 'topic', snippet: 'skin contest', read: true, created_at: ago(3000), ...doll },
]
const profile: SocialProfile = { status: 'ok', access: 'owner', locked: false, id: 'me', ...cyber, headline: 'sole founder + dev of elsewhere. mom. artist. apex predator.',
  mood: '🖤 machine-mode', status_line: '⏸ brb, coding', about: 'i missed the old web so i built it again. #oldweb',
  music: { title: 'myspace', artist: 'yameii', url: 'https://example.com' }, has_page: true, friendship: 'self',
  counts: { friends: 1204, posts: 342, photos: 88 }, top_friends: [doll, aero, witch, mint], can_sign: true, guestbook_mode: 'everyone',
  guestbook: [{ id: 'g1', ...doll, body: 'thanks for the add!!! ur page is SO cute 🖤🩷 top 8 me or i riot', created_at: ago(1500), can_remove: true }],
  journal: { id: 'j1', title: 'why i built elsewhere', excerpt: 'i was tired of the feed, everything looks the same now. i missed the old web: buddy lists, skins, away messages, ugly-cute pages…', published_at: ago(3000), tags: ['elsewhere', 'oldweb'] } }

;(globalThis as { __ewsMock?: unknown }).__ewsMock = (name: string, args: Record<string, unknown>) => {
  switch (name) {
    case 'get_elsewhere_social_me': return me
    case 'get_elsewhere_social_feed':
      if (args.p_post) return { post: photoPost, items: [{ ...photoPost.latest[0], replies: [photoPost.latest[1]] }, comment('c3', aero, 'obsessed', 30)], more: false }
      if (args.p_scope === 'photos') return { items: [photoPost, fourPics], more: false }
      return { items: feed, more: true }
    case 'get_elsewhere_notifications': return { items: notices, more: false, unread: 0 }
    case 'get_elsewhere_social_profile': return args.p_handle === 'pixelwitch404' ? { ...profile, ...witch, access: 'visitor', friendship: 'none', following: false, counts: { ...profile.counts, followers: 77 } } : { ...profile, following: false, counts: { ...profile.counts, followers: 8300 } }
    case 'get_elsewhere_profile': return { status: 'ok', published: true, handle: args.target_handle, display_name: 'x', doc: {} }
    case 'list_elsewhere_communities': return communities
    case 'get_elsewhere_community_page': return { community: { ...communities[0], rules: ['be nice', 'credit the artist, always', 'no stolen skins'], flairs: ['Showcase', 'Help', 'WIP'], banned: false,
      mods: [{ ...cyber, role: 'owner' }, { ...witch, role: 'mod' }] }, items: topics, more: false }
    case 'get_elsewhere_community_thread': return { post: { ...topics[1], body: 'full post text here' }, items: replies, community: { ...communities[0], rules: [], flairs: [], banned: false } }
    case 'get_elsewhere_asks': return { can_ask: false, mine: true, items: [{ id: 'k1', body: 'fav song rn?', answer: 'myspace by yameii', answered_at: ago(70), created_at: ago(90), anonymous: true, handle: null, display_name: null, avatar: null, can_delete: true },
      { id: 'k2', body: 'how do u make ur page so cute', answer: null, answered_at: null, created_at: ago(20), anonymous: false, ...doll, can_delete: true }] }
    case 'get_elsewhere_post_reports': return [{ post: 'p', kind: 'feed', parent: null, title: null, body: 'buy followers at spam.example', created_at: ago(50), handle: 'spammer', display_name: 'spammer', reports: 2, reasons: ['spam', 'scam link'] }]
    case 'get_elsewhere_home': return { views: 128, requests: 2, discoverable: true, tags: ['y2k', 'frutiger aero'], more: false,
      bulletins: [{ id: 'b1', ...doll, body: '~*~ new survey!! ~*~\nfill it out & repost so i can snoop ♡ 1. fav song rn? 2. last thing u bought? 3. who’s ur #1 in ur top 8 and why?? sign my guestbook if u read this', created_at: ago(12) },
        { id: 'b2', ...aero, body: 'new away message skin just dropped on my page, go look 🫧', created_at: ago(300) }],
      guestbook: [{ id: 'g1', ...doll, body: 'thanks for the add!!', created_at: ago(1500) }, { id: 'g2', ...mint, body: 'ur page is so cute', created_at: ago(900) }],
      saved: [doll, aero, witch].map(p => ({ handle: p.handle, display_name: p.display_name })) }
    case 'my_elsewhere_webrings': return [{ id: 'w1', name: 'frutiger aero ring', about: 'glossy pages only', mine: true, status: 'member', members: 24, pending: ['mintchoco'] },
      { id: 'w2', name: 'scene kids united', about: '', mine: false, status: 'member', members: 51, pending: [] }]
    case 'elsewhere_webring_nav': return { status: 'ok', name: 'ring', members: 24, prev: 'aerogrrl', random: 'mintchoco', next: 'dollfacedemon' }
    case 'search_elsewhere_profiles': return [{ ...doll, tags: ['scene', 'y2k'] }, { ...aero, tags: ['frutiger aero'] }]
    case 'random_elsewhere_profile': return 'aerogrrl'
    default: return null
  }
}

export default function SocialHarness() { return <SocialApp /> }
