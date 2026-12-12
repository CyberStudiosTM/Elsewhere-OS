import { useEffect, useRef } from 'react'
import { toolbarAction } from '../services/toolbarActions'
import { useStudioPreview } from '../services/previewFeatures'
import './ActivitiesMenu.css'

/** The Activities drop-down in conversation toolbars: Creative Studio (with SkinMapper under it). */
export default function ActivitiesMenu({ anchor, skin, onClose }: { anchor: HTMLElement | null; skin: 'classic' | 'dead-signal'; onClose: () => void }) {
  const menu = useRef<HTMLDivElement>(null)
  const studio = useStudioPreview()
  useEffect(() => {
    if (!anchor) return
    menu.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    const away = (event: MouseEvent) => {
      if (!menu.current?.contains(event.target as Node) && !anchor.contains(event.target as Node)) onClose()
    }
    const keys = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); anchor.focus() } }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', keys, true)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', keys, true) }
  }, [anchor, onClose])
  if (!anchor) return null
  const box = anchor.getBoundingClientRect()
  const left = Math.max(4, Math.min(box.left, window.innerWidth - 200))
  return <div ref={menu} className={`ew-activities-menu ew-activities-${skin}`} role="menu" aria-label="Activities"
    style={{ top: box.bottom + 2, left }}>
    <button type="button" role="menuitem" onClick={() => { onClose(); toolbarAction({ kind: 'social', query: 'feed=' }) }} title="Posts, forums, journals and profiles">Elsewhere Home…</button>
    {studio
      ? <button type="button" role="menuitem" onClick={() => { onClose(); toolbarAction({ kind: 'photo' }) }}>Creative Studio… <span>(beta)</span></button>
      : <button type="button" role="menuitem" disabled title="Coming soon">Creative Studio <span>(coming soon)</span></button>}
    <button type="button" role="menuitem" onClick={() => { onClose(); toolbarAction({ kind: 'skinmapper' }) }} title="Design your own Messenger skin">SkinMapper… <span>(beta)</span></button>
    <button type="button" role="menuitem" onClick={() => { onClose(); toolbarAction({ kind: 'media-player' }) }} title="Play your music and videos">Media Player… <span>(beta)</span></button>
    <button type="button" role="menuitem" onClick={() => { onClose(); toolbarAction({ kind: 'brb' }) }} title="Make an away message card">brb.exe…</button>
    {studio
      ? <button type="button" role="menuitem" title="Early test: Pixel Doll Studio is becoming an early-2000s dollz maker" onClick={() => { onClose(); toolbarAction({ kind: 'pixel-doll' }) }}>Pixel Doll Studio… <span>(beta)</span></button>
      : <button type="button" role="menuitem" disabled title="Coming soon">Pixel Doll Studio <span>(coming soon)</span></button>}
  </div>
}
