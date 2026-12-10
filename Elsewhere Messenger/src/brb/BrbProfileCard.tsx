import { useEffect, useRef, useState } from 'react'
import { getSharedAway, type SharedAway } from './brbCloud'
import { renderCard } from './brbCard'
import { readSavedStickers, stickerImages, toCardStickers, treasureCredit } from './brbStickers'
import { loadTreasures } from '../services/webTreasures'
import './BrbHost.css'

/** A profile's current away card (only while that person's away message is on). */
export default function BrbProfileCard({ handle }: { handle: string }) {
  const [card, setCard] = useState<{ handle: string; away: SharedAway | null; credits: string[] }>({ handle: '', away: null, credits: [] })
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let alive = true
    void getSharedAway(handle).then(async away => {
      const placed = readSavedStickers(away?.style.stickers)
      const list = placed.length ? await loadTreasures().catch(() => []) : []
      const credits = [...new Set(placed.map(s => list.find(t => t.id === s.source.id)).filter(t => t).map(t => treasureCredit(t!)).filter(Boolean))]
      if (alive) setCard({ handle, away, credits })
    }).catch(() => {})
    return () => { alive = false }
  }, [handle])
  const away = card.handle === handle ? card.away : null
  useEffect(() => {
    if (!away || !canvas.current) return
    const target = canvas.current
    const placed = readSavedStickers(away.style.stickers)
    void stickerImages(placed).then(images => renderCard(target, { body: away.body, skin: away.style.skin, effect: away.style.effect, icon: away.style.icon,
      handle: away.handle, nowPlaying: away.style.nowPlaying, stickers: toCardStickers(placed, images) }, 'square')).catch(() => {})
  }, [away])
  if (!away) return null
  return <figure className="ew-profile-away">
    <canvas ref={canvas} role="img" aria-label={`@${away.handle} is away: ${away.body}`} />
    <figcaption>@{away.handle} is away{card.credits.length ? ` · stickers from Web Treasures ${card.credits.join(', ')}` : ''}</figcaption>
  </figure>
}
