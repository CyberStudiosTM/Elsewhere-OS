import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { FONTS, INTEREST_LABELS, LAYOUT_DEFAULTS, PATTERNS, usesDesign, blankDoc, normalizeAssets, normalizeDesign, normalizeDoc, renderProfile, type ProfileData, type ProfileDoc } from './profileRender'
import { applyStarterLook, STARTER_LOOKS, starterThumb } from './starterLooks'
import { changeDisplayName, changeHandle, cleanHandle, validHandle, ownDomainKit, profileShortUrl, countProfileView, createPoll, getPoll, votePoll, myWebrings, setProfileSaved, webringNav, deleteBulletin, getMyProfile, getProfile, getProfileVersion, listProfileVersions, type ProfileVersion, postBulletin, profileWebUrl, removeGuestbookEntry, saveProfile, signGuestbook, unpublishProfile, type MyProfile } from '../services/profiles'
import { toolbarAction } from '../services/toolbarActions'
import { uploadProfilePicture } from '../services/profileMedia'
import { importPageFile, pickPageFile } from './pageImport'
import { ELSEWHERE_BUDDY_PREFIX } from '../services/connectedClient'
import Designer from './Designer'
import ExchangeApp from './ExchangeApp'
import BrbProfileCard from '../brb/BrbProfileCard'
import './profileRender.css'
import './ProfileApp.css'

// Elsewhere Profiles window: view anyone's profile (what the server lets you see) and, for your own,
// Quick Customize with a live preview. Drafts never go live until you press Publish.

const RECOVERY = 'elsewhere.profile.draft.v1'
/** One page import at a time (a second click while pictures upload is ignored). */
let importBusy = false
const params = () => new URLSearchParams(window.location.search)

/** Shrinks a picked image to a small data: URL (profiles store small pictures inline in v1). */
function shrinkImage(file: File, maxW: number, maxH: number): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) { reject(new Error('Pick a PNG, JPEG, GIF or WebP picture.')); return }
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(1, maxW / img.width, maxH / img.height)
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.width * scale)); canvas.height = Math.max(1, Math.round(img.height * scale))
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(url)
      let out = canvas.toDataURL('image/webp', 0.86)
      if (!out.startsWith('data:image/webp')) out = canvas.toDataURL('image/jpeg', 0.86)
      if (out.length > 400000) out = canvas.toDataURL('image/jpeg', 0.7)
      resolve(out)
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That picture couldn’t be opened.')) }
    img.src = url
  })
}

function Preview({ data, onOpen, buttons, onChanged }: { data: ProfileData; onOpen: (handle: string) => void; buttons: { label: string; onClick: () => void; primary?: boolean }[]; onChanged: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState('home')
  useEffect(() => {
    if (!ref.current) return
    renderProfile(ref.current, data, {
      page, onOpenPage: setPage, pageHref: slug => '?page=' + encodeURIComponent(slug),
      getPoll, votePoll, webringNav: id => webringNav(id, data.handle || ''), countView: data.handle && data.access !== 'owner' ? () => countProfileView(data.handle!) : undefined,
      profileHref: handle => '?profile=' + encodeURIComponent(handle),
      onOpenProfile: onOpen,
      railButtons: buttons,
      onSign: async body => { await signGuestbook(data.handle!, body); onChanged() },
      onRemoveEntry: async id => { await removeGuestbookEntry(id); onChanged() },
      onPostBulletin: async body => { await postBulletin(body); onChanged() },
      onDeleteBulletin: async id => { if (window.confirm('Delete this bulletin?')) { await deleteBulletin(id); onChanged() } },
    })
  }, [data, onOpen, buttons, onChanged, page])
  return <div ref={ref} className="pa-preview" />
}

/** A fresh profile (no words or picture yet): switching looks needs no warning. */
const isBlankLook = (d: ProfileDoc) => !d.about.trim() && !d.avatar && !d.headline.trim() && !d.mood.trim()

export default function ProfileApp() {
  const [handle, setHandle] = useState(() => params().get('profile') || 'me')
  const [editing, setEditing] = useState(() => params().get('edit') === '1')
  const [data, setData] = useState<ProfileData | null>(null)
  const [mine, setMine] = useState<MyProfile | null>(null)
  const [doc, setDoc] = useState<ProfileDoc>(() => blankDoc())
  const [visibility, setVisibility] = useState<MyProfile['visibility']>('public')
  const [guestbook, setGuestbook] = useState<MyProfile['guestbook']>('friends')
  const [dirty, setDirty] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [choosing, setChoosing] = useState(false)
  const [viewAs, setViewAs] = useState<'me' | 'friend' | 'public'>('me')
  const [versions, setVersions] = useState<ProfileVersion[] | string | null>(null)
  const [startPage, setStartPage] = useState('')
  const [mode, setMode] = useState<'quick' | 'designer'>(() => params().get('mode') === 'designer' ? 'designer' : 'quick')

  const load = useCallback(async () => {
    setError('')
    try {
      const me = await getMyProfile().catch(() => null)
      setMine(me)
      // The old separate Home hub is now part of the Home feed: old links and menus land there.
      if (handle === '~home') { toolbarAction({ kind: 'social', query: 'feed=' }); if (isTauri()) void getCurrentWindow().close(); return }
      if (handle === '~exchange') { if (!me) setError('Sign in to Elsewhere to use the Creative Exchange.'); else setDoc(normalizeDoc(me.draft)); return }
      const target = handle === 'me' ? me?.handle : handle
      if (!target) { setError('Sign in to Elsewhere to see profiles.'); return }
      setData(await getProfile(target))
      if (me && target === me.handle) {
        let draft = me.draft
        try { const saved = JSON.parse(localStorage.getItem(RECOVERY) || 'null'); if (saved?.handle === me.handle && saved.doc) { draft = saved.doc; setDirty(true); setNotice('Restored your unsaved changes.') } } catch { /* none */ }
        const empty = !draft || !Object.keys(draft).length
        setDoc(empty ? blankDoc() : normalizeDoc(draft))
        setVisibility(me.visibility); setGuestbook(me.guestbook)
        if (empty && editing) setChoosing(true)
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) }
  }, [handle, editing])
  useEffect(() => { void load() }, [load])
  useEffect(() => { if (!notice) return; const t = window.setTimeout(() => setNotice(''), 3500); return () => window.clearTimeout(t) }, [notice])
  // Keep unsaved edits safe if the window closes.
  useEffect(() => {
    if (!dirty || !mine) return
    const t = window.setTimeout(() => { try { localStorage.setItem(RECOVERY, JSON.stringify({ handle: mine.handle, doc })) } catch { /* full */ } }, 500)
    return () => window.clearTimeout(t)
  }, [doc, dirty, mine])

  const isMine = Boolean(mine && data?.handle === mine.handle)
  const change = (next: Partial<ProfileDoc>) => { setDoc(d => ({ ...d, ...next })); setDirty(true) }
  const theme = (next: Partial<ProfileDoc['theme']>) => { setDoc(d => ({ ...d, theme: { ...d.theme, ...next } })); setDirty(true) }

  // While editing, preview the draft exactly as visitors will see it once published.
  const previewData = useMemo<ProfileData | null>(() => {
    if (data && isMine && !editing && viewAs !== 'me') {
      // Preview as someone else: what a friend or the public would get (the server enforces the real thing).
      const blocked = visibility === 'private' || (viewAs === 'public' && visibility === 'friends')
      if (!data.published) return { status: 'locked', handle: data.handle, display_name: data.display_name, card: { message: 'Not published yet: visitors see “Profile not found” until you publish.' }, signed_in: true }
      if (blocked) return { status: 'locked', handle: data.handle, display_name: data.display_name, card: { message: doc.privateCard.message }, signed_in: viewAs === 'friend' }
      return { ...data, access: viewAs === 'friend' ? 'friend' : 'visitor', published: true, signed_in: viewAs === 'friend',
        can_sign: viewAs === 'friend' && guestbook !== 'off', guestbook: (data.guestbook || []).map(entry => ({ ...entry, mine: false })) }
    }
    if (!data || !editing || !isMine || !mine) return data
    const byId = new Map(mine.friends.map(f => [f.id, f]))
    return { ...data, doc, access: 'owner', published: data.published, guestbook_mode: guestbook,
      top_friends: doc.topFriends.map(id => byId.get(id)).filter((f): f is NonNullable<typeof f> => !!f) }
  }, [data, editing, isMine, mine, doc, guestbook, viewAs, visibility])

  async function save(publish: boolean) {
    setError('')
    try {
      await saveProfile(normalizeDoc(doc), visibility, guestbook, publish)
      setDirty(false); localStorage.removeItem(RECOVERY)
      setNotice(publish ? 'Published! Your profile is live ♡' : 'Draft saved. Publish when you’re ready.')
      await load()
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) }
  }
  function close() {
    if (dirty && !window.confirm('You have unsaved profile changes. Close anyway? (They’ll be restored next time.)')) return
    if (isTauri()) void getCurrentWindow().close(); else window.close()
  }
  const open = useCallback((next: string) => { setEditing(false); setHandle(next); setData(null) }, [])

  /** Import page from the profile or the Exchange: adds the page to my draft, then opens it in the Visual Designer. */
  const importPage = useCallback(async () => {
    if (!mine || importBusy) return
    const file = await pickPageFile()
    if (!file) return
    importBusy = true
    try {
      const out = await importPageFile(normalizeDoc(doc), file, uploadProfilePicture, setNotice)
      try { localStorage.setItem(RECOVERY, JSON.stringify({ handle: mine.handle, doc: out.doc })) } catch { /* full */ }
      setDoc(out.doc); setDirty(true); setStartPage(out.slug); setMode('designer'); setEditing(true)
      if (handle !== mine.handle) { setHandle(mine.handle); setData(null) }
      setNotice(`Imported “${out.name}” as a new page. Pick it in the Pages panel to check it, then publish ♡`)
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) } finally { importBusy = false }
  }, [mine, doc, handle])

  const buttons = useMemo(() => {
    const list: { label: string; onClick: () => void; primary?: boolean }[] = []
    if (!data || data.status === 'missing') return list
    // Always one click back to the Elsewhere home feed (the social hub window).
    const feed = { label: '🦋 Home feed', onClick: () => void toolbarAction({ kind: 'social', query: 'feed=' }) }
    if (isMine) {
      if (!editing) list.push({ label: '✎ Edit profile', onClick: () => setEditing(true), primary: true })
      list.push({ label: '🔗 Copy link', onClick: () => { void navigator.clipboard?.writeText(profileWebUrl(data.handle!)).then(() => setNotice('Profile link copied.')) } })
      list.push(feed)
      list.push({ label: '✦ Exchange', onClick: () => open('~exchange') })
      list.push({ label: '⇪ Import page', onClick: () => void importPage() })
      if (!editing) list.push({ label: viewAs === 'me' ? '👁 View as: me' : viewAs === 'friend' ? '👁 View as: a friend' : '👁 View as: the public',
        onClick: () => setViewAs(v => v === 'me' ? 'friend' : v === 'friend' ? 'public' : 'me') })
    } else {
      if (data.id && data.access === 'friend') list.push({ label: '💬 Message', primary: true, onClick: () => toolbarAction({ kind: 'open-contact', personId: ELSEWHERE_BUDDY_PREFIX + data.id }) })
      list.push(feed)
      if (mine) list.push({ label: 'My profile', onClick: () => open(mine.handle) })
      if (mine && data.handle) list.push({ label: '☆ Save', onClick: () => { void setProfileSaved(data.handle!, true).then(() => setNotice('Saved to your Home ♡'), cause => setError(cause instanceof Error ? cause.message : String(cause))) } })
    }
    return list
  }, [data, isMine, editing, mine, open, viewAs, importPage])

  const pickTopFriend = (id: string, on: boolean) => change({ topFriends: on ? [...doc.topFriends, id].slice(0, 12) : doc.topFriends.filter(f => f !== id) })
  const moveTopFriend = (id: string, step: -1 | 1) => {
    const list = [...doc.topFriends]; const i = list.indexOf(id); const j = i + step
    if (i < 0 || j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]; change({ topFriends: list })
  }
  async function pickImage(kind: 'avatar' | 'banner', files: FileList | null) {
    const file = files?.[0]; if (!file) return
    try { change({ [kind]: await shrinkImage(file, kind === 'avatar' ? 360 : 1200, kind === 'avatar' ? 360 : 400) } as Partial<ProfileDoc>) }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) }
  }

  return <div className="pa-app">
    <div className="pa-titlebar" data-tauri-drag-region>
      <span data-tauri-drag-region>🦋 {handle === '~home' ? 'Elsewhere Home' : handle === '~exchange' ? 'Elsewhere Creative Exchange' : editing ? `Profile Workshop · ${mode === 'designer' ? 'Visual Designer' : 'Quick Customize'}` : 'Elsewhere Profile'}{dirty ? ' •' : ''}</span>
      {isTauri() && <>
        <button type="button" aria-label="Minimize" onClick={() => void getCurrentWindow().minimize()}>_</button>
        <button type="button" aria-label="Maximize" onClick={() => void getCurrentWindow().toggleMaximize()}>□</button>
      </>}
      <button type="button" className="pa-close" aria-label="Close" onClick={close}>×</button>
    </div>
    {(notice || error) && <p className={error ? 'pa-banner is-error' : 'pa-banner'} role={error ? 'alert' : 'status'}>{error || notice}</p>}
    {choosing && <div className="pa-backdrop"><section className="pa-dialog pa-dialog-wide" role="dialog" aria-label="Choose your starting look">
      <h2>Choose your starting look ♡</h2>
      <p>Pick a look, then make it yours: your picture, words, song, Top 8 and guestbook fill in by themselves. You can change everything later.</p>
      <div className="pa-looks">{STARTER_LOOKS.map(look => <button type="button" key={look.id} onClick={() => {
          if (doc.theme.look !== look.id && !isBlankLook(doc) && !window.confirm(`Switch to ${look.name}? Your colors and layout change. Your words, pictures and friends stay.`)) return
          setDoc(d => applyStarterLook(d, look)); setDirty(true); setChoosing(false)
        }} aria-pressed={doc.theme.look === look.id}>
        <img src={starterThumb(look.id)} alt="" loading="lazy" />
        <strong>{look.name}</strong><small>{look.vibe}</small></button>)}</div>
      <p className="pa-looks-or">or start plain:</p>
      <div className="pa-layouts">
        <button type="button" onClick={() => { setDoc(d => ({ ...d, layout: 'classic', theme: { ...LAYOUT_DEFAULTS.classic } })); setDirty(true); setChoosing(false) }}>
          <span className="pa-layout-art pa-art-classic" aria-hidden="true"><i /><i /><i /><i /></span>
          <strong>Classic Profile</strong><small>A two-column homepage inspired by 2005–2008 profile pages.</small></button>
        <button type="button" onClick={() => { setDoc(d => ({ ...d, layout: 'original', theme: { ...LAYOUT_DEFAULTS.original } })); setDirty(true); setChoosing(false) }}>
          <span className="pa-layout-art pa-art-original" aria-hidden="true"><i /><i /><i /></span>
          <strong>Elsewhere Original</strong><small>Glossy Elsewhaero panels with floating modules.</small></button>
      </div>
      <button type="button" className="pa-skip" onClick={() => setChoosing(false)}>{isBlankLook(doc) ? 'Skip for now' : 'Close'}</button>
    </section></div>}
    {handle === '~exchange' ? <div className="pa-body pa-home">{mine && <ExchangeApp me={mine.handle} draft={doc} onImportPage={() => void importPage()} onOpenProfile={open} onNotice={setNotice} onError={setError}
      onApply={(kind, pkg) => {
        // Build the new draft, keep it in the recovery slot (so nothing is lost), then open it in the Visual Designer.
        const base = normalizeDoc(doc)
        const theme = { ...base.theme, ...(pkg.theme && typeof pkg.theme === 'object' ? pkg.theme : {}) }
        const z = base.design.elements.reduce((m, e) => Math.max(m, e.z), 0) + 1
        const next = kind === 'layout'
          ? normalizeDoc({ ...base, theme, assets: [...base.assets, ...normalizeAssets(pkg.assets).filter(a => !base.assets.some(b => b.id === a.id))], design: { ...normalizeDesign(pkg.design), on: true } })
          : kind === 'style' ? normalizeDoc({ ...base, theme })
          : normalizeDoc({ ...base, design: { ...base.design, on: true, elements: [...base.design.elements, { id: Math.random().toString(36).slice(2, 10), kind: 'code', x: 40, y: 40, w: 480, h: 280, z, code: { html: pkg.html, css: pkg.css, js: pkg.js }, style: {} }] } })
        try { localStorage.setItem(RECOVERY, JSON.stringify({ handle: mine.handle, doc: next })) } catch { /* full */ }
        setMode(kind === 'style' ? 'quick' : 'designer'); setEditing(true); setHandle(mine.handle); setData(null)
      }} />}</div>
    : handle === '~home' ? <div className="pa-body"><p className="pa-empty">Opening your Home feed…</p></div>
    : editing && isMine && mode === 'designer' && previewData ? <div className="pa-body pa-designer">
      <Designer doc={doc} data={previewData} dirty={dirty} onDoc={next => { setDoc(next); setDirty(true) }} onSave={publish => void save(publish)}
        onLeave={() => setMode('quick')} pickImage={file => shrinkImage(file, 800, 800)} onError={setError} createPoll={createPoll} listWebrings={myWebrings} uploadPicture={uploadProfilePicture} startPage={startPage} onExit={() => void (dirty ? save(false) : Promise.resolve()).then(() => setEditing(false))} />
    </div> : <div className={editing && isMine ? 'pa-body is-editing' : 'pa-body'}>
      {editing && isMine && <aside className="pa-editor" aria-label="Quick Customize">
        <div className="pa-editor-actions">
          <button type="button" onClick={() => void save(false)} disabled={!dirty}>💾 Save draft</button>
          <button type="button" className="is-primary" onClick={() => void save(true)}>✦ Publish</button>
          <button type="button" onClick={() => { if (!dirty || window.confirm('Leave the editor? Your draft is kept.')) setEditing(false) }}>👁 View</button>
          <button type="button" onClick={() => setMode('designer')}>✦ Visual Designer</button>
        </div>
        {usesDesign(doc) && <small>Your profile uses your Visual Designer page. Text, pictures and friends you set here still show in its pieces.</small>}
        {data?.published && <button type="button" className="pa-link" onClick={() => { if (window.confirm('Unpublish your profile? Visitors will see “Profile not found” until you publish again.')) void unpublishProfile().then(load) }}>Unpublish</button>}

        {mine && <NameAndHandle mine={mine} onChanged={(next, message) => { setNotice(message); if (next) { setHandle(next); setData(null) } void load() }} onError={setError} />}
        <details open><summary>Layout & colors</summary>
          <button type="button" className="pa-looks-open" onClick={() => setChoosing(true)}>🎨 Starter looks{doc.theme.look ? ` · ${STARTER_LOOKS.find(l => l.id === doc.theme.look)?.name ?? ''}` : ''}</button>
          {doc.theme.look && <button type="button" className="pa-link" onClick={() => theme({ look: undefined })}>Use plain colors (no look)</button>}
          <label>Layout<select value={doc.layout} onChange={e => change({ layout: e.target.value as ProfileDoc['layout'], theme: { ...LAYOUT_DEFAULTS[e.target.value as ProfileDoc['layout']] } })}>
            <option value="original">Elsewhere Original</option><option value="classic">Classic Profile</option></select></label>
          <div className="pa-colors">{([['bg', 'Background'], ['panel', 'Panels'], ['heading', 'Headings'], ['accent', 'Accent'], ['ink', 'Text']] as const).map(([key, label]) =>
            <label key={key}>{label}<input type="color" value={doc.theme[key]} onChange={e => theme({ [key]: e.target.value })} /></label>)}</div>
          <label>Font<select value={doc.theme.font} onChange={e => theme({ font: e.target.value })}>{FONTS.map(f => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}</select></label>
          <label>Background pattern<select value={doc.theme.pattern} onChange={e => theme({ pattern: e.target.value })}>{PATTERNS.map(p => <option key={p} value={p}>{p}</option>)}</select></label>
        </details>
        <details open><summary>Picture & banner</summary>
          <label>Profile picture<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={e => void pickImage('avatar', e.target.files)} /></label>
          {doc.avatar && <button type="button" className="pa-link" onClick={() => change({ avatar: '' })}>Remove picture</button>}
          <label>Banner<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={e => void pickImage('banner', e.target.files)} /></label>
          {doc.banner && <button type="button" className="pa-link" onClick={() => change({ banner: '' })}>Remove banner</button>}
        </details>
        <details open><summary>About you</summary>
          <label>Headline<input value={doc.headline} maxLength={120} onChange={e => change({ headline: e.target.value })} placeholder="somewhere between a daydream and a computer screen" /></label>
          <label>Mood<input value={doc.mood} maxLength={60} onChange={e => change({ mood: e.target.value })} placeholder="dreamy ☁" /></label>
          <label>Status<input value={doc.status} maxLength={160} onChange={e => change({ status: e.target.value })} placeholder="what are you up to?" /></label>
          <label>About me<textarea rows={6} value={doc.about} maxLength={5000} onChange={e => change({ about: e.target.value })} /></label>
        </details>
        <details><summary>Interests</summary>
          {doc.interests.map((row, i) => <div key={i} className="pa-row">
            <select value={row.label} onChange={e => change({ interests: doc.interests.map((r, j) => j === i ? { ...r, label: e.target.value } : r) })}>{[...new Set([...INTEREST_LABELS, row.label])].map(l => <option key={l}>{l}</option>)}</select>
            <input value={row.value} maxLength={600} onChange={e => change({ interests: doc.interests.map((r, j) => j === i ? { ...r, value: e.target.value } : r) })} />
            <button type="button" aria-label="Remove" onClick={() => change({ interests: doc.interests.filter((_, j) => j !== i) })}>✕</button></div>)}
          {doc.interests.length < 10 && <button type="button" onClick={() => change({ interests: [...doc.interests, { label: 'General', value: '' }] })}>+ Add interest</button>}
        </details>
        <details><summary>Profile song</summary>
          <label>Song title<input value={doc.music.title} maxLength={120} onChange={e => change({ music: { ...doc.music, title: e.target.value } })} /></label>
          <label>Artist<input value={doc.music.artist} maxLength={120} onChange={e => change({ music: { ...doc.music, artist: e.target.value } })} /></label>
          <label>Listen link (https)<input value={doc.music.url} onChange={e => change({ music: { ...doc.music, url: e.target.value } })} placeholder="https://…" /></label>
          <small>Songs never auto-play: visitors choose to listen.</small>
        </details>
        <details><summary>Links</summary>
          {doc.links.map((link, i) => <div key={i} className="pa-row">
            <input value={link.label} maxLength={60} placeholder="Label" onChange={e => change({ links: doc.links.map((l, j) => j === i ? { ...l, label: e.target.value } : l) })} />
            <input value={link.url} placeholder="https://…" onChange={e => change({ links: doc.links.map((l, j) => j === i ? { ...l, url: e.target.value } : l) })} />
            <button type="button" aria-label="Remove" onClick={() => change({ links: doc.links.filter((_, j) => j !== i) })}>✕</button></div>)}
          {doc.links.length < 12 && <button type="button" onClick={() => change({ links: [...doc.links, { label: '', url: '' }] })}>+ Add link</button>}
        </details>
        <details><summary>Top Friends ({doc.topFriends.length}/12)</summary>
          {!mine?.friends.length && <small>Add friends in Messenger to show them here.</small>}
          {doc.topFriends.map(id => { const f = mine?.friends.find(x => x.id === id); return f && <div key={id} className="pa-row pa-top">
            <span>{f.display_name} <small>@{f.handle}</small></span>
            <button type="button" aria-label="Move up" onClick={() => moveTopFriend(id, -1)}>▲</button><button type="button" aria-label="Move down" onClick={() => moveTopFriend(id, 1)}>▼</button>
            <button type="button" aria-label="Remove" onClick={() => pickTopFriend(id, false)}>✕</button></div> })}
          {mine?.friends.filter(f => !doc.topFriends.includes(f.id)).map(f => <button key={f.id} type="button" className="pa-add-friend" disabled={doc.topFriends.length >= 12} onClick={() => pickTopFriend(f.id, true)}>+ {f.display_name} <small>@{f.handle}</small></button>)}
        </details>
        <details><summary>Sections</summary>
          {(Object.keys(doc.sections) as (keyof ProfileDoc['sections'])[]).map(key => <label key={key} className="pa-check"><input type="checkbox" checked={doc.sections[key]} onChange={e => change({ sections: { ...doc.sections, [key]: e.target.checked } })} /> {key === 'friends' ? 'Top Friends' : key[0].toUpperCase() + key.slice(1)}</label>)}
        </details>
        {mine && <details><summary>Your web address</summary>
          <label>Your free link<input readOnly value={profileShortUrl(mine.handle)} onFocus={e => e.target.select()} /></label>
          <button type="button" onClick={() => { void navigator.clipboard?.writeText(profileShortUrl(mine.handle)).then(() => setNotice('Link copied.')) }}>Copy link</button>
          <small>Pages get their own links too: add /page-name after your @handle.</small>
          <strong>Use your own domain</strong>
          <small>Own a domain? Download this little page, put it on a free host (GitHub Pages, Neocities or Cloudflare Pages) and connect your domain there. It always shows your latest published profile.</small>
          <button type="button" onClick={() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ownDomainKit(mine.handle, mine.display_name)], { type: 'text/html' })); a.download = 'index.html'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000) }}>⬇ Download my website kit</button>
        </details>}
        <details onToggle={e => { if ((e.target as HTMLDetailsElement).open && versions === null) void listProfileVersions().then(setVersions, () => setVersions('Version history isn’t switched on yet (run supabase/12_profile_versions.sql).')) }}><summary>Version history</summary>
          {versions === null && <small>Loading…</small>}
          {typeof versions === 'string' && <small>{versions}</small>}
          {Array.isArray(versions) && !versions.length && <small>Every time you publish, a copy is kept here (your last 30).</small>}
          {Array.isArray(versions) && versions.map((v, i) => <div key={v.id} className="pa-row pa-top">
            <span>{new Date(v.created_at).toLocaleString()}{i === 0 ? ' · live now' : ''}</span>
            <button type="button" onClick={() => { if (dirty && !window.confirm('Replace your current draft with this version? Your live profile won’t change until you publish.')) return
              void getProfileVersion(v.id).then(found => { setDoc(normalizeDoc(found)); setDirty(true); setNotice('Version loaded into your draft. Publish to make it live.') }, cause => setError(cause instanceof Error ? cause.message : String(cause))) }}>Load into draft</button>
          </div>)}
        </details>
        <details open><summary>Privacy</summary>
          <label>Who can see my profile<select value={visibility} onChange={e => { setVisibility(e.target.value as MyProfile['visibility']); setDirty(true) }}>
            <option value="public">Everyone, including the web</option><option value="friends">Friends only</option><option value="private">Only me</option></select></label>
          <label>Guestbook<select value={guestbook} onChange={e => { setGuestbook(e.target.value as MyProfile['guestbook']); setDirty(true) }}>
            <option value="everyone">Anyone signed in can sign</option><option value="friends">Friends can sign</option><option value="off">Off</option></select></label>
          <label>Message for people who can’t see it<input value={doc.privateCard.message} maxLength={300} onChange={e => change({ privateCard: { message: e.target.value } })} placeholder="This profile is just for friends ♡" /></label>
          <small>Privacy is checked by Elsewhere’s server, so hidden things are never sent to people who can’t see them.</small>
        </details>
      </aside>}
      <main className="pa-view">{previewData?.handle && <BrbProfileCard handle={previewData.handle} />}{previewData ? <Preview data={previewData} onOpen={open} buttons={buttons} onChanged={() => void load()} /> : !error && <p className="pa-loading">Loading…</p>}</main>
    </div>}
  </div>
}

/** Display name + @handle. These save straight away (they aren't part of the draft you publish). */
function NameAndHandle({ mine, onChanged, onError }: { mine: MyProfile; onChanged: (newHandle: string | null, message: string) => void; onError: (message: string) => void }) {
  const [name, setName] = useState(mine.display_name)
  const [handle, setHandleText] = useState(mine.handle)
  const [busy, setBusy] = useState(false)
  useEffect(() => { setName(mine.display_name); setHandleText(mine.handle) }, [mine.display_name, mine.handle])
  const wanted = cleanHandle(handle)
  const handleProblem = wanted && !validHandle(wanted) ? '3 to 30 characters: lowercase letters, numbers, _ and .' : ''
  const run = async (job: () => Promise<void>) => {
    setBusy(true)
    try { await job() } catch (cause) { onError(cause instanceof Error ? cause.message : String(cause)) } finally { setBusy(false) }
  }
  return <details open><summary>Name & @handle</summary>
    <label>Display name<input value={name} maxLength={60} onChange={e => setName(e.target.value)} /></label>
    <button type="button" disabled={busy || !name.trim() || name.trim() === mine.display_name}
      onClick={() => void run(async () => { await changeDisplayName(name); onChanged(null, 'Name updated ♡') })}>Save name</button>
    <label>@handle<input value={handle} maxLength={31} spellCheck={false} autoCapitalize="none" onChange={e => setHandleText(e.target.value.toLowerCase())} aria-invalid={Boolean(handleProblem)} /></label>
    {handleProblem && <small className="pa-warn">{handleProblem}</small>}
    <button type="button" disabled={busy || !wanted || Boolean(handleProblem) || wanted === mine.handle}
      onClick={() => {
        if (!window.confirm(`Change your @handle to @${wanted}?

Your friends, messages and posts stay with you. Old links to @${mine.handle} forward to your new handle for 30 days. You can change it again in 14 days.`)) return
        void run(async () => { const next = await changeHandle(wanted); onChanged(next, `You're @${next} now ♡`) })
      }}>Change @handle</button>
    <small>Names change any time. Your @handle can change once every 14 days.</small>
  </details>
}
