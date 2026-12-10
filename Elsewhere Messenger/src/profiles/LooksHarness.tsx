import { blankDoc, renderProfile, type ProfileData } from './profileRender'
import { applyStarterLook, STARTER_LOOKS } from './starterLooks'
import './profileRender.css'

// Development only (vite dev server, ?looks-harness&look=<id>): a starter look with sample data, for checking the
// looks and making the gallery thumbnails. Never included in the app build.

const DOLL = 'https://elsewhereos.online/app/web-treasures/dolls/'
const sample: ProfileData = {
  status: 'ok', access: 'visitor', handle: 'yourname', display_name: 'your name', published: true, guestbook_mode: 'everyone', can_sign: true, signed_in: true,
  top_friends: [{ handle: 'bestie', display_name: 'bestie' }, { handle: 'ur_crush', display_name: 'ur crush' }, { handle: 'twin', display_name: 'twin' }, { handle: 'angel', display_name: 'angel' }],
  guestbook: [{ id: 'g1', body: 'omg ur page is so cute ♡ top 8 me??', created_at: '2026-12-10T10:00:00Z', handle: 'bestie', display_name: 'bestie', mine: false },
    { id: 'g2', body: 'thanks for the add!!', created_at: '2026-12-09T10:00:00Z', handle: 'ur_crush', display_name: 'ur crush', mine: false }],
  bulletins: [],
}

export default function LooksHarness() {
  const id = new URLSearchParams(location.search).get('look') || STARTER_LOOKS[0].id
  const look = STARTER_LOOKS.find(l => l.id === id) || STARTER_LOOKS[0]
  const base = { ...blankDoc(look.layout), headline: 'welcome to my little corner of elsewhere ♡', mood: '✦ dreamy', status: 'brb, decorating my page',
    about: 'this is your space! write about what you love, what you make and what you’re listening to. elsewhere is all about pages that feel like you ♡',
    music: { title: 'your song here', artist: 'pick one in Quick Customize', url: '' },
    interests: [{ label: 'Music', value: 'everything 2000s' }, { label: 'Games', value: 'cozy + spooky' }, { label: 'Heroes', value: 'my besties' }, { label: 'General', value: 'blinkies, glitter, old web' }],
    avatar: DOLL + 'doll-collection-blonde-cute-glitter-sparkle-doll-credit-gg.gif' }
  const doc = applyStarterLook(base, look)
  return <>
    <nav style={{ position: 'fixed', zIndex: 50, left: 8, bottom: 8, display: 'flex', flexWrap: 'wrap', gap: 4, maxWidth: 'calc(100vw - 16px)', padding: 6, borderRadius: 10, background: '#0b2a4ae6', font: '12px Tahoma, sans-serif' }}>
      {STARTER_LOOKS.map(l => <a key={l.id} href={`?looks-harness&look=${l.id}`} style={{ padding: '4px 9px', borderRadius: 6, color: '#fff', textDecoration: 'none', fontWeight: 'bold', background: l.id === look.id ? '#ff4fb0' : 'transparent' }}>{l.name}</a>)}
    </nav>
    <div style={{ minHeight: '100vh' }} ref={el => { if (el) renderProfile(el, { ...sample, doc }, { profileHref: () => '#' }) }} />
  </>
}
