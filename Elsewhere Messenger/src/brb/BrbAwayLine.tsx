import { useEffect, useState } from 'react'
import { cloud } from '../services/connectedClient'
import { useMyAway, type AwayMessage } from './brbCloud'
import './BrbHost.css'

/** The signed-in person's id in this window (main window holds the Elsewhere sign-in). */
function useCloudUserId() {
  const [id, setId] = useState('')
  useEffect(() => {
    if (!cloud) return
    let alive = true
    void cloud.auth.getSession().then(({ data }) => { if (alive) setId(data.session?.user.email_confirmed_at ? data.session.user.id : '') }).catch(() => {})
    const { data } = cloud.auth.onAuthStateChange((_event, session) => setId(session?.user.email_confirmed_at ? session.user.id : ''))
    return () => { alive = false; data.subscription.unsubscribe() }
  }, [])
  return id
}

/** One line for a buddy row or your own profile header: the away icon plus the message. */
export function AwayLine({ away, className = '' }: { away: AwayMessage | undefined | null; className?: string }) {
  if (!away?.is_active) return null
  return <span className={'ew-away-line ' + className} title={away.body}>{away.style.icon} {away.body}</span>
}

/** Your own away message under your name (Buddy list header, both skins). */
export function MyAwayLine({ className = '' }: { className?: string }) {
  const away = useMyAway(useCloudUserId())
  return <AwayLine away={away} className={className} />
}
