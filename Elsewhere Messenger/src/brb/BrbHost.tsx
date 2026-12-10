import { useEffect, useRef, useState } from 'react'
import { cloud } from '../services/connectedClient'
import { updateLocalPresence, type LocalPresence } from '../services/localSession'
import { clearAwayMessage, noteSignupFinished, useMyAway, watchBrbChanges } from './brbCloud'
import { openBrb } from './brbWindow'
import './BrbHost.css'

// Main window only. Keeps presence in step with brb.exe and asks the two questions from DESIGN.md:
// - picking Away offers "write an away message?";
// - switching back to Online, or sending a message while away, asks "welcome back! turn off your away message?".

type Prompt = 'offer' | 'welcome' | null

export default function BrbHost({ userId, presence, skin }: { userId: string; presence: LocalPresence | undefined; skin: 'classic' | 'dead-signal' }) {
  const away = useMyAway(userId)
  const active = Boolean(away?.is_active)
  const [prompt, setPrompt] = useState<Prompt>(null)
  const [error, setError] = useState('')
  // Which away message (by its start time) the person already said "Keep it on" to.
  const [kept, setKept] = useState('')
  const [suppressOffer, setSuppressOffer] = useState(false)
  const [seenPresence, setSeenPresence] = useState(presence)

  // React to status changes while rendering (no effect needed).
  if (presence !== seenPresence) {
    setSeenPresence(presence)
    if (userId && presence === 'Away' && seenPresence !== 'Away') {
      if (suppressOffer) setSuppressOffer(false)
      else if (!active) setPrompt('offer')
    } else if (userId && presence === 'Online' && seenPresence === 'Away' && active) setPrompt('welcome')
    else if (presence !== 'Away' && prompt === 'offer') setPrompt(null)
  }

  useEffect(() => { if (userId) noteSignupFinished() }, [userId])

  // brb.exe "Set as my status" sets presence to Away here (the main window owns presence).
  useEffect(() => watchBrbChanges(detail => {
    if (detail.presence !== 'Away') return
    setSuppressOffer(true)
    setPrompt(previous => previous === 'offer' ? null : previous)
    updateLocalPresence('Away')
  }), [])

  // Sending a message while away (from any window) asks once per away message.
  const latest = useRef({ active, since: away?.away_since || '', kept })
  useEffect(() => { latest.current = { active, since: away?.away_since || '', kept } }, [active, away?.away_since, kept])
  useEffect(() => {
    if (!cloud || !userId) return
    const client = cloud
    const channel = client.channel('elsewhere-brb-sent-' + userId + '-' + crypto.randomUUID())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'elsewhere_messages', filter: `sender_id=eq.${userId}` }, event => {
        const row = event.new as { kind?: string }
        const now = latest.current
        if (row.kind === 'auto' || !now.active || now.kept === now.since) return
        setPrompt('welcome')
      }).subscribe()
    return () => { void client.removeChannel(channel) }
  }, [userId])

  if (!prompt || !userId) return null
  if (prompt === 'welcome' && !active) return null
  const close = () => { setPrompt(null); setError('') }
  return <div className={`ew-brb-prompt ew-brb-prompt-${skin}`} role="dialog" aria-label={prompt === 'welcome' ? 'Welcome back' : 'Away message'}>
    <div className="ew-brb-prompt-title"><span aria-hidden="true" />{prompt === 'welcome' ? 'welcome back!' : 'brb.exe'}<button type="button" aria-label="Close" onClick={close}>✕</button></div>
    {prompt === 'welcome' ? <>
      <p>welcome back! turn off your away message?</p>
      <div className="ew-brb-prompt-actions">
        <button type="button" className="ew-brb-primary" onClick={() => void clearAwayMessage().then(close).catch(cause => setError(cause instanceof Error ? cause.message : String(cause)))}>Yes, I'm back</button>
        <button type="button" onClick={() => { setKept(away?.away_since || ''); close() }}>Keep it on</button>
      </div>
    </> : <>
      <p>you're away. write an away message?</p>
      <div className="ew-brb-prompt-actions">
        <button type="button" className="ew-brb-primary" onClick={() => { close(); void openBrb().catch(console.error) }}>write one ✦</button>
        <button type="button" onClick={close}>not now</button>
      </div>
    </>}
    {error && <p role="alert" className="ew-brb-error">{error}</p>}
  </div>
}
