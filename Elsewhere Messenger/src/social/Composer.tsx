import { useEffect, useRef, useState, type FormEvent } from 'react'
import Avatar from './Avatar'
import { Quote } from './PostCard'
import { useSocial } from './socialContext'
import { errorText, PHOTO_TYPES, social, uploadPhoto, type Post } from './socialApi'

const MOODS = ['🖤 machine-mode', '✨ sparkly', '😴 sleepy', '🥰 in love', '😤 annoyed', '🎧 vibing', '💻 coding', '🌙 dreamy', '🍓 cute', '👻 spooky']
const icon = (name: string) => `/approved/classic-icons/toolbar-${name}.png`
type Picked = { file: File; url: string; alt: string }

/** New post / quote post: text, up to four photos, mood, now playing and @buddies. */
export default function Composer({ quoting, onPosted, onCancel, autoFocus = false }: {
  quoting?: Post; onPosted: () => void; onCancel?: () => void; autoFocus?: boolean
}) {
  const { me, account } = useSocial()
  const [body, setBody] = useState('')
  const [photos, setPhotos] = useState<Picked[]>([])
  const [mood, setMood] = useState('')
  const [playing, setPlaying] = useState('')
  const [open, setOpen] = useState<'mood' | 'playing' | 'tag' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const text = useRef<HTMLTextAreaElement>(null)
  const files = useRef<HTMLInputElement>(null)
  useEffect(() => { if (autoFocus) text.current?.focus() }, [autoFocus])
  useEffect(() => () => photos.forEach(p => URL.revokeObjectURL(p.url)), []) // eslint-disable-line react-hooks/exhaustive-deps

  if (!me || !account) return null
  const pick = (list: FileList | null) => {
    setError('')
    const next = [...(list ?? [])].filter(f => {
      if (!(f.type in PHOTO_TYPES) || f.size > 3145728) { setError('Photos must be PNG, JPEG, WebP or GIF, under 3 MB each.'); return false }
      return true
    })
    setPhotos(current => [...current, ...next.map(file => ({ file, url: URL.createObjectURL(file), alt: '' }))].slice(0, 4))
    if (files.current) files.current.value = ''
  }
  const tag = (handle: string) => {
    const field = text.current
    const insert = (body && !/\s$/.test(body) ? ' ' : '') + '@' + handle + ' '
    setBody(current => (current + insert).slice(0, 2000))
    setOpen(null)
    window.setTimeout(() => field?.focus())
  }
  const ready = (body.trim() || photos.length || quoting) && photos.every(p => p.alt.trim())
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!ready || busy) return
    if (quoting && !body.trim() && !photos.length) { setError('Add a comment to quote this post.'); return }
    setBusy(true); setError('')
    try {
      const paths: string[] = []
      for (const p of photos) paths.push(await uploadPhoto(account!, p.file))
      await social.publish({ body, photos: paths, alts: photos.map(p => p.alt.trim()), mood, nowPlaying: playing, repostOf: quoting?.id })
      photos.forEach(p => URL.revokeObjectURL(p.url))
      setBody(''); setPhotos([]); setMood(''); setPlaying(''); setOpen(null)
      onPosted()
    } catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }

  return <form className="ews-compose" onSubmit={e => void submit(e)}><fieldset disabled={busy}>
    <div className="ews-compose-row">
      <Avatar person={me} />
      <textarea ref={text} value={body} onChange={e => setBody(e.target.value)} maxLength={2000} rows={body.length > 80 ? 4 : 2}
        placeholder={quoting ? 'add your thoughts…' : `what’s on your mind, ${me.display_name}?`} aria-label={quoting ? 'Quote comment' : 'New post'} />
    </div>
    {quoting && <Quote post={quoting} />}
    {photos.length > 0 && <div className="ews-picked">{photos.map((p, i) => <div key={p.url} className="ews-picked-one">
      <img src={p.url} alt="" />
      <button type="button" className="ews-x" aria-label="Remove photo" onClick={() => { URL.revokeObjectURL(p.url); setPhotos(photos.filter(x => x !== p)) }}>×</button>
      <input value={p.alt} maxLength={180} required placeholder="describe this photo" aria-label={`Photo ${i + 1} description`}
        onChange={e => setPhotos(photos.map(x => x === p ? { ...x, alt: e.target.value } : x))} />
    </div>)}</div>}
    {(mood || open === 'mood') && <label className="ews-extra"><span>feeling</span>
      <input list="ews-moods" value={mood} maxLength={40} onChange={e => setMood(e.target.value)} placeholder="pick or type a mood" autoFocus={open === 'mood'} />
      <datalist id="ews-moods">{MOODS.map(m => <option key={m} value={m} />)}</datalist></label>}
    {(playing || open === 'playing') && <label className="ews-extra"><span>now playing</span>
      <input value={playing} maxLength={120} onChange={e => setPlaying(e.target.value)} placeholder="song · artist" autoFocus={open === 'playing'} /></label>}
    {open === 'tag' && <div className="ews-tagpick">{me.friends.length ? me.friends.map(f =>
      <button type="button" key={f.id} onClick={() => tag(f.handle)}><Avatar person={f} size={22} />{f.display_name}</button>)
      : <span className="ews-muted">Add friends to tag them.</span>}</div>}
    <div className="ews-tools">
      <input ref={files} type="file" hidden multiple accept={Object.keys(PHOTO_TYPES).join(',')} onChange={e => pick(e.target.files)} />
      <button type="button" className="ews-btn" disabled={photos.length >= 4} onClick={() => files.current?.click()}><img src={icon('picture')} alt="" />Photo</button>
      <button type="button" className="ews-btn" aria-pressed={open === 'mood'} onClick={() => setOpen(open === 'mood' ? null : 'mood')}><img src={icon('emoticons')} alt="" />Mood</button>
      <button type="button" className="ews-btn" aria-pressed={open === 'playing'} onClick={() => setOpen(open === 'playing' ? null : 'playing')}><img src={icon('audio')} alt="" />Now playing</button>
      <button type="button" className="ews-btn" aria-pressed={open === 'tag'} onClick={() => setOpen(open === 'tag' ? null : 'tag')}><img src={icon('invite')} alt="" />Tag buddies</button>
      <span className="ews-spacer" />
      {onCancel && <button type="button" className="ews-btn" onClick={onCancel}>Cancel</button>}
      <button type="submit" className="ews-btn ews-go" disabled={!ready}>{busy ? 'Posting…' : quoting ? 'Quote' : 'Post'}</button>
    </div>
    {photos.some(p => !p.alt.trim()) && <p className="ews-muted">Add a short description to each photo so everyone can enjoy it.</p>}
    {error && <p className="ews-note" role="alert">{error}</p>}
  </fieldset></form>
}
