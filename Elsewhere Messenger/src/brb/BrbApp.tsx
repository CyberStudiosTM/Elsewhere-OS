import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import '@fontsource/anton/400.css'
import '@fontsource/nunito/600.css'
import '@fontsource/nunito/800.css'
import '@fontsource/nunito/800-italic.css'
import { BRB_STARTERS, MAX_AWAY_LENGTH, type StarterMood } from './brbStarters'
import { BRB_SKINS, BRB_SKIN_GROUPS, brbSkin, isSkinLocked, type BrbSkin } from './brbSkins'
import { AWAY_ICONS, BRB_EFFECTS, applyTextEffect, isEffectLocked, type BrbEffect } from './brbEffects'
import { canvasToPng, cardFileName, cardMessageBox, renderCard, stickersCoverMessage, type CardFormat, type CardInput } from './brbCard'
import { readSavedStickers, saveStickers, stickerImages, tidySticker, toCardStickers, treasureCredit, type BrbSticker } from './brbStickers'
import { StickerPanel, StickerStage } from './BrbStickerUi'
import { loadTreasures } from '../services/webTreasures'
import { afterSaveToast, bumpCardCount, maybeLater, momentToast, readLastPopup, saveLastPopup, type BrbToast, type PopupMemory } from './brbPopups'
import {
  archiveCard, brbAccount, brbShareUrl, bumpBrbStat, deleteArchived, getSharedAway, listArchive, noteSignupStarted, setAwayMessage,
  type ArchivedAway, type AwayStyle, type SharedAway,
} from './brbCloud'
import { openSignupPage } from '../services/mainAccount'
import { toolbarAction } from '../services/toolbarActions'
import { openMediaPlayer } from '../media/mediaWindow'
import './BrbApp.css'

// brb.exe: Write → Style → Stickers → Share. Making and saving cards works signed out; the account
// features (set as status, auto-reply, archive, share link) appear once you're signed in to Elsewhere.

type Step = 'write' | 'style' | 'stickers' | 'share'
type Account = { id: string; handle: string } | null
const DRAFT = 'elsewhere.brb.draft.v1'
/** The saved style is capped at 2 KB in the database; drop stickers from the end until it fits. */
const STYLE_BUDGET = 1500

const timeNow = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const query = () => new URLSearchParams(window.location.search)

type Draft = { body: string; skin: string; effect: BrbEffect; icon: string; nowPlaying: string; showPlaying: boolean; showSince: boolean; autoReply: boolean; stickers: BrbSticker[] }
function readDraftStickers(value: unknown): BrbSticker[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, 12).flatMap(raw => {
    const s = raw as Partial<BrbSticker>
    const source = s?.source
    if (!source || (source.kind !== 'treasure' && source.kind !== 'mine') || typeof source.id !== 'string' || source.id.length > 80) return []
    if (![s.x, s.y, s.w, s.aspect].every(n => typeof n === 'number' && Number.isFinite(n))) return []
    return [tidySticker({ key: typeof s.key === 'string' ? s.key.slice(0, 20) : Math.random().toString(36).slice(2, 10), source,
      x: s.x!, y: s.y!, w: s.w!, aspect: Math.min(20, Math.max(0.05, s.aspect!)), rotation: typeof s.rotation === 'number' ? s.rotation : 0, flip: s.flip === true })]
  })
}
function readDraft(): Draft {
  const fallback: Draft = { body: BRB_STARTERS[0].lines[0], skin: 'classic', effect: 'none', icon: '🌙', nowPlaying: '', showPlaying: false, showSince: true, autoReply: true, stickers: [] }
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT) || 'null') as Partial<Draft> | null
    if (!saved || typeof saved !== 'object') return fallback
    return {
      body: typeof saved.body === 'string' ? saved.body.slice(0, MAX_AWAY_LENGTH) : fallback.body,
      skin: brbSkin(saved.skin).id,
      effect: BRB_EFFECTS.some(e => e.id === saved.effect) ? saved.effect as BrbEffect : 'none',
      icon: AWAY_ICONS.includes(saved.icon as typeof AWAY_ICONS[number]) ? saved.icon as string : '🌙',
      nowPlaying: typeof saved.nowPlaying === 'string' ? saved.nowPlaying.slice(0, 120) : '',
      showPlaying: saved.showPlaying === true, showSince: saved.showSince !== false, autoReply: saved.autoReply !== false,
      stickers: readDraftStickers(saved.stickers),
    }
  } catch { return fallback }
}

function Toast({ toast, skin, onAction, onClose, onLater }: { toast: BrbToast; skin: BrbSkin; onAction: () => void; onClose: () => void; onLater: () => void }) {
  return <div className={`brb-toast brb-toast-${skin.id}`} role="status" aria-live="polite">
    <div className="brb-toast-title"><span aria-hidden="true" className="brb-butterfly" />elsewhere<button type="button" onClick={onClose} aria-label="Close">✕</button></div>
    <p>{toast.line}</p>
    <div className="brb-toast-actions">
      {toast.action && <button type="button" className="brb-primary" onClick={onAction}>{toast.actionLabel}</button>}
      <button type="button" onClick={onLater}>maybe later</button>
    </div>
  </div>
}

export default function BrbApp() {
  const [step, setStep] = useState<Step>('write')
  const [draft, setDraft] = useState<Draft>(readDraft)
  const [since, setSince] = useState(timeNow)
  const [mood, setMood] = useState<StarterMood>('emo')
  const [format, setFormat] = useState<CardFormat>('story')
  const [account, setAccount] = useState<Account>(null)
  const [accountChecked, setAccountChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [toast, setToast] = useState<BrbToast | null>(null)
  const memory = useRef<PopupMemory>({ lastLine: readLastPopup(), silenced: false })
  const [archive, setArchive] = useState<ArchivedAway[] | null>(null)
  const [sharedHandle] = useState(() => query().get('u') || '')
  const [shared, setShared] = useState<SharedAway | null | 'missing'>(null)
  const preview = useRef<HTMLCanvasElement>(null)
  const sharedCanvas = useRef<HTMLCanvasElement>(null)
  const signedIn = Boolean(account)
  const skin = brbSkin(draft.skin)
  const update = (patch: Partial<Draft>) => setDraft(current => ({ ...current, ...patch }))

  useEffect(() => { document.title = 'brb.exe' }, [])
  useEffect(() => {
    let alive = true
    const check = () => void brbAccount().then(next => { if (alive) { setAccount(next); setAccountChecked(true) } })
    check()
    window.addEventListener('focus', check)
    return () => { alive = false; window.removeEventListener('focus', check) }
  }, [])
  useEffect(() => {
    const timer = window.setTimeout(() => { try { localStorage.setItem(DRAFT, JSON.stringify(draft)) } catch { /* private mode */ } }, 400)
    return () => window.clearTimeout(timer)
  }, [draft])
  useEffect(() => { if (!notice) return; const t = window.setTimeout(() => setNotice(''), 3200); return () => window.clearTimeout(t) }, [notice])

  // A shared link (/brb/?u=handle) shows that person's current card first.
  useEffect(() => {
    if (!sharedHandle) return
    let alive = true
    void getSharedAway(sharedHandle).then(card => {
      if (!alive) return
      setShared(card || 'missing')
      if (card) {
        const next = momentToast(memory.current, 'shared-link')
        if (next) setToast(next)
      }
    })
    return () => { alive = false }
  }, [sharedHandle])

  // Signing out (or a locked skin from an old draft) falls back to a free skin/effect.
  const activeSkin = isSkinLocked(skin, signedIn) && accountChecked ? BRB_SKINS[0] : skin
  const activeEffect = isEffectLocked(draft.effect, signedIn) && accountChecked ? 'none' : draft.effect

  const style: AwayStyle = useMemo(() => {
    const base: AwayStyle = { skin: activeSkin.id, effect: activeEffect, icon: draft.icon, ...(draft.showPlaying && draft.nowPlaying.trim() ? { nowPlaying: draft.nowPlaying.trim() } : {}) }
    const stickers = saveStickers(draft.stickers)
    while (stickers.length && JSON.stringify({ ...base, stickers }).length > STYLE_BUDGET) stickers.pop()
    return stickers.length ? { ...base, stickers } : base
  }, [activeSkin.id, activeEffect, draft.icon, draft.showPlaying, draft.nowPlaying, draft.stickers])
  const [selectedSticker, setSelectedSticker] = useState<string | null>(null)
  const [credits, setCredits] = useState<string[]>([])
  const input: CardInput = useMemo(() => ({
    body: draft.body, skin: activeSkin.id, effect: activeEffect, icon: draft.icon, handle: account?.handle,
    nowPlaying: draft.showPlaying ? draft.nowPlaying : '', since: draft.showSince ? since : '', autoReply: signedIn && draft.autoReply,
  }), [draft, activeSkin.id, activeEffect, account, since, signedIn])

  useEffect(() => {
    let current = true
    const frame = window.requestAnimationFrame(() => {
      if (current && preview.current) void renderCard(preview.current, input, format).catch(() => {})
    })
    return () => { current = false; window.cancelAnimationFrame(frame) }
  }, [input, format])
  useEffect(() => {
    if (!shared || shared === 'missing' || !sharedCanvas.current) return
    const canvas = sharedCanvas.current
    let alive = true
    const placed = readSavedStickers(shared.style.stickers)
    void stickerImages(placed).then(images => renderCard(canvas, { body: shared.body, skin: shared.style.skin, effect: shared.style.effect, icon: shared.style.icon, handle: shared.handle,
      nowPlaying: shared.style.nowPlaying, stickers: toCardStickers(placed, images) }, 'story')).catch(() => {})
    // The share page credits the Web Treasure creators (never file names).
    if (placed.length) void loadTreasures().then(list => {
      const names = [...new Set(placed.map(s => list.find(t => t.id === s.source.id)).filter(t => t).map(t => treasureCredit(t!)).filter(Boolean))]
      if (alive) setCredits(names)
    }).catch(() => {})
    return () => { alive = false }
  }, [shared])

  const showToast = useCallback((next: BrbToast | null) => {
    if (!next) return
    saveLastPopup(next.line)
    setToast(next)
  }, [])

  function startSignup() {
    noteSignupStarted()
    openSignupPage()
  }
  function signIn() {
    if (isTauri()) toolbarAction({ kind: 'accounts' })
    else window.location.href = import.meta.env.BASE_URL
  }

  function pickSkin(next: BrbSkin) {
    if (isSkinLocked(next, signedIn)) { showToast(momentToast(memory.current, 'locked-skin')); return }
    update({ skin: next.id })
  }
  function pickEffect(next: BrbEffect) {
    if (isEffectLocked(next, signedIn)) { showToast(momentToast(memory.current, 'locked-skin')); return }
    update({ effect: next })
  }

  /** Save first (download or the share sheet), then count it and show one toast. */
  async function save(target: CardFormat) {
    if (!draft.body.trim()) { setError('Write your away message first.'); setStep('write'); return }
    setBusy(true); setError('')
    try {
      const canvas = document.createElement('canvas')
      const images = await stickerImages(draft.stickers)
      const placed = toCardStickers(draft.stickers, images)
      await renderCard(canvas, { ...input, stickers: placed }, target)
      const box = cardMessageBox(canvas)
      if (box && stickersCoverMessage(placed, box, target)
        && !window.confirm('A sticker is covering your away message, so people might not be able to read it. Save anyway?')) {
        setStep('stickers'); return
      }
      const blob = await canvasToPng(canvas)
      const file = new File([blob], cardFileName(target), { type: 'image/png' })
      const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
      if (coarse && navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'brb.exe' }) } catch (cause) {
          if (cause instanceof DOMException && cause.name === 'AbortError') return
          download(blob, file.name)
        }
      } else download(blob, file.name)
      afterSave()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally { setBusy(false) }
  }
  function download(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = name; a.rel = 'noopener'
    document.body.appendChild(a); a.click(); a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 4000)
  }
  function afterSave(kind: 'save' | 'share' = 'save') {
    const made = kind === 'save' ? bumpCardCount() : 0
    if (kind === 'save') bumpBrbStat('cards_made')
    if (account && kind === 'save') void archiveCard(draft.body.trim(), style).then(() => setArchive(null)).catch(() => {})
    const { toast: next, memory: after } = afterSaveToast(memory.current, signedIn, made)
    memory.current = after
    showToast(next)
  }

  const copyText = (draft.icon + ' ' + applyTextEffect(draft.body, activeEffect)).trim()
  async function copy(text: string, done: string) {
    try { await navigator.clipboard.writeText(text); setNotice(done) } catch { window.prompt('Copy this:', text) }
  }

  async function setStatus() {
    if (!account) { signIn(); return }
    if (!draft.body.trim()) { setError('Write your away message first.'); setStep('write'); return }
    setBusy(true); setError('')
    try {
      await setAwayMessage(draft.body.trim(), style, draft.autoReply)
      setArchive(null)
      setNotice(draft.autoReply ? 'You’re away ✦ friends see it, and auto-reply is on.' : 'You’re away ✦ friends see it under your name.')
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) } finally { setBusy(false) }
  }
  async function shareLink() {
    if (!account) { signIn(); return }
    await copy(brbShareUrl(account.handle), 'Link copied ✦ it shows your card while your away message is on.')
    afterSave('share')
  }
  function runToastAction(item: BrbToast) {
    setToast(null)
    if (item.action === 'signup') startSignup()
    else if (item.action === 'set-status') void setStatus()
    else if (item.action === 'share-link') void shareLink()
    else if (item.action === 'media-player') { if (isTauri()) toolbarAction({ kind: 'media-player' }); else void openMediaPlayer() }
    else if (item.action === 'archive') setStep('share')
    else if (item.action === 'make-own') { setShared(null); setStep('write') }
  }

  useEffect(() => {
    if (!account || step !== 'share' || archive) return
    let alive = true
    void listArchive().then(items => { if (alive) setArchive(items) }).catch(() => { if (alive) setArchive([]) })
    return () => { alive = false }
  }, [account, step, archive])

  const native = isTauri()
  const win = native ? getCurrentWindow() : null
  const vars = { '--brb-title': activeSkin.ui.titlebar, '--brb-title-text': activeSkin.ui.titleText, '--brb-panel': activeSkin.ui.panel, '--brb-ink': activeSkin.ui.ink,
    '--brb-accent': activeSkin.ui.accent, '--brb-accent-text': activeSkin.ui.accentText, '--brb-frame': activeSkin.ui.frame } as CSSProperties

  return <div className={`brb-app brb-skin-${activeSkin.id}`} style={vars}>
    <header className="brb-titlebar" data-tauri-drag-region>
      <span className="brb-butterfly" aria-hidden="true" />
      <strong data-tauri-drag-region>brb.exe</strong>
      <span className="brb-grow" data-tauri-drag-region />
      {accountChecked && (account
        ? <span className="brb-who">@{account.handle}</span>
        : <span className="brb-who-actions"><button type="button" onClick={signIn}>sign in</button><button type="button" className="brb-primary" onClick={startSignup}>free account ✦</button></span>)}
      {win && <span className="brb-controls">
        <button type="button" aria-label="Minimize" onClick={() => void win.minimize()}>_</button>
        <button type="button" aria-label="Maximize" onClick={() => void win.toggleMaximize()}>□</button>
        <button type="button" aria-label="Close" className="brb-close" onClick={() => void win.close()}>✕</button>
      </span>}
    </header>

    {sharedHandle && shared && <section className="brb-shared" aria-label="Shared away message">
      {shared === 'missing'
        ? <p className="brb-muted">@{sharedHandle.replace(/^@/, '')} isn’t away right now.</p>
        : <canvas ref={sharedCanvas} className="brb-shared-card" aria-label={`@${shared.handle} is away: ${shared.body}`} />}
      {shared !== 'missing' && credits.length > 0 && <p className="brb-muted brb-credits">stickers from Web Treasures {credits.join(', ')}</p>}
      <button type="button" className="brb-primary brb-big" onClick={() => { setShared(null); setStep('write') }}>make your own on brb.exe ✦</button>
    </section>}

    {!(sharedHandle && shared) && <div className="brb-main">
      <div className="brb-preview-wrap">
        <div className={`brb-stage brb-preview-${format}`}>
          <canvas ref={preview} className="brb-preview" role="img" aria-label={`Card preview: ${applyTextEffect(draft.body, activeEffect)}`} />
          <StickerStage stickers={draft.stickers} format={format} selected={step === 'stickers' ? selectedSticker : null}
            onSelect={key => { setSelectedSticker(key); if (key) setStep('stickers') }} onChange={stickers => update({ stickers })} />
        </div>
        <div className="brb-format" role="radiogroup" aria-label="Card shape">
          <button type="button" role="radio" aria-checked={format === 'story'} onClick={() => setFormat('story')}>story 9:16</button>
          <button type="button" role="radio" aria-checked={format === 'square'} onClick={() => setFormat('square')}>square post</button>
        </div>
      </div>

      <div className="brb-panel">
        <nav className="brb-steps" aria-label="Steps">
          {(['write', 'style', 'stickers', 'share'] as Step[]).map((name, i) => <button key={name} type="button" aria-current={step === name ? 'step' : undefined} onClick={() => setStep(name)}>
            <b>{i + 1}</b> {name}</button>)}
        </nav>

        {step === 'write' && <section className="brb-step">
          <label className="brb-label" htmlFor="brb-body">your away message</label>
          <textarea id="brb-body" value={draft.body} maxLength={MAX_AWAY_LENGTH} rows={4} placeholder="brb…"
            onChange={event => update({ body: event.target.value.slice(0, MAX_AWAY_LENGTH) })} />
          <small className="brb-count">{draft.body.length}/{MAX_AWAY_LENGTH}</small>
          <div className="brb-label">need a starter?</div>
          <div className="brb-chips" role="tablist" aria-label="Starter moods">
            {BRB_STARTERS.map(group => <button key={group.mood} type="button" role="tab" aria-selected={mood === group.mood} onClick={() => setMood(group.mood)}>{group.mood}</button>)}
          </div>
          <ul className="brb-starters">
            {BRB_STARTERS.find(group => group.mood === mood)!.lines.map(line => <li key={line}><button type="button" onClick={() => update({ body: line })}>{line}</button></li>)}
          </ul>
          <div className="brb-label">add-ons</div>
          <label className="brb-check"><input type="checkbox" checked={draft.showPlaying} onChange={event => update({ showPlaying: event.target.checked })} /> ♫ now playing</label>
          {draft.showPlaying && <input className="brb-input" type="text" value={draft.nowPlaying} maxLength={120} placeholder="what's playing in your Media Player"
            onChange={event => update({ nowPlaying: event.target.value })} />}
          <label className="brb-check"><input type="checkbox" checked={draft.showSince} onChange={event => { update({ showSince: event.target.checked }); if (event.target.checked) setSince(timeNow()) }} /> away since {since}</label>
          <label className={'brb-check' + (signedIn ? '' : ' brb-locked')} title={signedIn ? undefined : 'Auto-reply needs a free Elsewhere account'}>
            <input type="checkbox" disabled={!signedIn} checked={signedIn && draft.autoReply} onChange={event => update({ autoReply: event.target.checked })} />
            ✦ auto-reply {signedIn ? '' : <span className="brb-lock" aria-label="members only">🔒</span>}
          </label>
          <button type="button" className="brb-primary brb-next" onClick={() => setStep('style')}>next: style →</button>
        </section>}

        {step === 'style' && <section className="brb-step">
          <div className="brb-label">skin</div>
          <div className="brb-skin-groups">
            {BRB_SKIN_GROUPS.map(group => <details key={group.id} className="brb-skin-group" open={group.id === 'brb.exe' || group.skins.some(item => item.id === activeSkin.id)}>
              <summary>{group.name} <span className="brb-muted">({group.skins.length})</span></summary>
              <div className="brb-skins">
                {group.skins.map(item => {
                  const locked = isSkinLocked(item, signedIn)
                  return <button key={item.id} type="button" className={`brb-skin brb-swatch-${item.id}`} aria-pressed={activeSkin.id === item.id}
                    aria-label={locked ? `${item.name} (members only)` : item.name} onClick={() => pickSkin(item)}>
                    <span className="brb-swatch" aria-hidden="true" style={item.family === 'brb.exe' ? undefined : { background: item.ui.titlebar, borderColor: item.ui.frame }} />
                    {item.name}{locked && <span className="brb-lock" aria-hidden="true">🔒</span>}
                  </button>
                })}
              </div>
            </details>)}
          </div>
          <div className="brb-label">text effect</div>
          <div className="brb-chips">
            {BRB_EFFECTS.map(item => {
              const locked = isEffectLocked(item.id, signedIn)
              return <button key={item.id} type="button" aria-pressed={activeEffect === item.id} aria-label={locked ? `${item.label} (members only)` : item.label}
                className={`brb-effect-${item.id}`} onClick={() => pickEffect(item.id)}>{item.label}{locked && <span className="brb-lock" aria-hidden="true">🔒</span>}</button>
            })}
          </div>
          <div className="brb-label">away icon</div>
          <div className="brb-icons">
            {AWAY_ICONS.map(icon => <button key={icon} type="button" aria-pressed={draft.icon === icon} onClick={() => update({ icon })}>{icon}</button>)}
          </div>
          <button type="button" className="brb-primary brb-next" onClick={() => setStep('stickers')}>next: stickers →</button>
        </section>}

        {step === 'stickers' && <>
          <StickerPanel stickers={draft.stickers} selected={selectedSticker} onSelect={setSelectedSticker} onChange={stickers => update({ stickers })} />
          <button type="button" className="brb-primary brb-next" onClick={() => { setSelectedSticker(null); setStep('share') }}>next: share →</button>
        </>}

        {step === 'share' && <section className="brb-step">
          <div className="brb-share-row">
            <button type="button" className="brb-primary brb-big" disabled={busy} onClick={() => void save('story')}>⬇ save story card</button>
            <button type="button" className="brb-primary brb-big" disabled={busy} onClick={() => void save('square')}>⬇ save square post</button>
          </div>
          <button type="button" onClick={() => void copy(copyText, 'Copied ✦ paste it in your bio.')}>copy text for bios</button>
          <div className="brb-label">elsewhere</div>
          {signedIn ? <>
            <label className="brb-check"><input type="checkbox" checked={draft.autoReply} onChange={event => update({ autoReply: event.target.checked })} /> ✦ auto-reply to friends while I’m away</label>
            <button type="button" className="brb-primary" disabled={busy} onClick={() => void setStatus()}>set as my status</button>
            <button type="button" onClick={() => void shareLink()}>copy my share link</button>
            <div className="brb-label">my archive</div>
            {archive === null ? <p className="brb-muted">loading…</p> : !archive.length ? <p className="brb-muted">cards you save show up here.</p>
              : <ul className="brb-archive">{archive.map(item => <li key={item.id}>
                <span>{item.style.icon} {item.body}</span>
                <small>{new Date(item.created_at).toLocaleDateString()}</small>
                <button type="button" onClick={() => {
                  update({ body: item.body, skin: item.style.skin, effect: item.style.effect, icon: item.style.icon,
                    nowPlaying: item.style.nowPlaying || '', showPlaying: Boolean(item.style.nowPlaying), stickers: readSavedStickers(item.style.stickers) })
                  setStep('write')
                }}>use again</button>
                <button type="button" aria-label="Delete from archive" onClick={() => void deleteArchived(item.id).then(() => setArchive(list => list?.filter(row => row.id !== item.id) ?? null)).catch(() => {})}>✕</button>
              </li>)}</ul>}
          </> : <div className="brb-join">
            <p>with a free elsewhere account you can set this as your status, auto-reply to friends, get a share link and keep an archive.</p>
            <button type="button" className="brb-primary" onClick={startSignup}>make a free account ✦</button>
            <button type="button" onClick={signIn}>i have one, sign in</button>
          </div>}
        </section>}

        {error && <p className="brb-error" role="alert">{error}</p>}
        {notice && <p className="brb-notice" role="status">{notice}</p>}
      </div>
    </div>}

    {toast && <Toast toast={toast} skin={activeSkin} onAction={() => runToastAction(toast)} onClose={() => setToast(null)}
      onLater={() => { memory.current = maybeLater(memory.current); setToast(null) }} />}
  </div>
}
