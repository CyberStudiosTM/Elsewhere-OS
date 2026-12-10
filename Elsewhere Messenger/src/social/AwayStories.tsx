import { useEffect, useRef, useState } from 'react'
import { normalizeStyle } from '../brb/brbCloud'
import { renderCard, type CardFormat } from '../brb/brbCard'
import { readSavedStickers, stickerImages, toCardStickers } from '../brb/brbStickers'
import { brbHref, messengerHref, profileHref, timeAgo, type Friend } from './socialApi'

/** Friends' active brb.exe away messages, shown like stories. */
const SEEN = 'elsewhere.social.seen-aways'
const storyKey = (f: Friend) => f.id + '@' + f.away!.away_since
function readSeen(): string[] { try { return JSON.parse(localStorage.getItem(SEEN) || '[]') } catch { return [] } }

export default function AwayStories({ friends }: { friends: Friend[] }) {
  const [seen, setSeen] = useState<string[]>(readSeen)
  // Unseen first (newest first), then ones already looked at — ordered by what was seen when the page opened,
  // so the row doesn't reshuffle while you flip through.
  const [seenAtOpen] = useState(seen)
  const away = friends.filter(f => f.away).sort((a, b) => Number(seenAtOpen.includes(storyKey(a))) - Number(seenAtOpen.includes(storyKey(b)))
    || b.away!.away_since.localeCompare(a.away!.away_since))
  const [viewing, setViewing] = useState<number | null>(null)
  const current = viewing === null ? null : away[viewing]
  // Open a story (or close with null) and remember it as seen on this device.
  const view = (index: number | null) => {
    const story = index === null ? null : away[Math.max(0, Math.min(away.length - 1, index))]
    setViewing(story ? away.indexOf(story) : null)
    if (!story) return
    const key = storyKey(story)
    setSeen(list => {
      if (list.includes(key)) return list
      const next = [...list.slice(-200), key]
      try { localStorage.setItem(SEEN, JSON.stringify(next)) } catch { /* private mode */ }
      return next
    })
  }
  const viewRef = useRef(view)
  useEffect(() => { viewRef.current = view })
  useEffect(() => {
    if (viewing === null) return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') viewRef.current(null)
      if (e.key === 'ArrowRight') viewRef.current(viewing + 1)
      if (e.key === 'ArrowLeft') viewRef.current(viewing - 1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [viewing])

  return <section className="ews-win"><div className="ews-bar">⏸ away messages</div><div className="ews-body ews-soft">
    <div className="ews-stories">
      <a className="ews-story ews-story-add" href={brbHref}><span className="ews-ring">+</span>set yours</a>
      {away.map((f, i) => <button type="button" className="ews-story" key={f.id} onClick={() => view(i)} aria-label={`${f.display_name} is away: ${f.away!.body}`}>
        <span className={'ews-ring' + (seen.includes(storyKey(f)) ? ' ews-ring-seen' : '')}><AwayCanvas friend={f} format="story" /></span>{f.display_name}
      </button>)}
      {!away.length && <p className="ews-muted ews-stories-empty">When your buddies set an away message in brb.exe, it shows up here.</p>}
    </div>
  </div>
  {current && <div className="ews-viewer" role="dialog" aria-modal="true" aria-label={`${current.display_name}'s away message`} onClick={() => view(null)}>
    <div className="ews-viewer-card" onClick={e => e.stopPropagation()}>
      <AwayCanvas friend={current} format="story" />
      <p><b>{current.display_name}</b> has been away {timeAgo(current.away!.away_since)}</p>
      <div className="ews-viewer-acts">
        <button type="button" className="ews-btn" disabled={viewing === 0} onClick={() => view((viewing ?? 1) - 1)}>‹</button>
        <a className="ews-btn ews-go" href={messengerHref}>Message</a>
        <a className="ews-btn" href={profileHref(current.handle)}>Profile</a>
        <button type="button" className="ews-btn" onClick={() => view(null)}>Close</button>
        <button type="button" className="ews-btn" disabled={viewing === away.length - 1} onClick={() => view((viewing ?? 0) + 1)}>›</button>
      </div>
    </div>
  </div>}
  </section>
}

function AwayCanvas({ friend, format }: { friend: Friend; format: CardFormat }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const target = canvas.current
    if (!target || !friend.away) return
    const style = normalizeStyle(friend.away.style)
    const placed = readSavedStickers(style.stickers)
    void stickerImages(placed).then(images => renderCard(target, {
      body: friend.away!.body, skin: style.skin, effect: style.effect, icon: style.icon, handle: friend.handle,
      nowPlaying: style.nowPlaying, stickers: toCardStickers(placed, images),
    }, format)).catch(() => {})
  }, [friend, format])
  return <canvas ref={canvas} role="img" aria-label={`${friend.display_name}: ${friend.away?.body ?? ''}`} />
}
