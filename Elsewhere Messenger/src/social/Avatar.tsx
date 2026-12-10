import { useState } from 'react'
import type { Person } from './socialApi'

const initials = (name: string) => [...name.trim()].filter(ch => /\p{L}|\p{N}/u.test(ch)).slice(0, 1).join('').toUpperCase() || '✦'
const hue = (text: string) => [...text].reduce((sum, ch) => sum + ch.codePointAt(0)!, 0) % 360

/** A round profile picture with a status dot; falls back to a colored initial. */
export default function Avatar({ person, size = 42, status, className = '' }: {
  person: Pick<Person, 'avatar' | 'display_name' | 'handle'>; size?: number; status?: 'online' | 'away' | 'busy' | 'offline'; className?: string
}) {
  const [broken, setBroken] = useState<string | null>(null)
  const src = person.avatar && broken !== person.avatar ? person.avatar : null
  return <span className={'ews-av ' + className + (status ? ' ews-st-' + status : '')} style={{ width: size, height: size }}>
    {src ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(src)} />
      : <span className="ews-av-blank" aria-hidden="true" style={{ background: `linear-gradient(hsl(${hue(person.handle)} 90% 88%), hsl(${hue(person.handle) + 40} 85% 78%))`, fontSize: size * 0.42 }}>{initials(person.display_name || person.handle)}</span>}
  </span>
}
