import { useState } from 'react'
import { LICENSES } from '../services/exchange'
import { readSkinFile, shareSkin } from '../services/exchangeSkins'
import { exportPackage, type SkinProject } from './skinProject'

// File → Share to Exchange…: packs the open skin exactly like Export, checks it, and shares it to the
// Creative Exchange. Private by default: nobody else sees it until the owner picks Public or Unlisted.

export default function ShareSkinDialog({ project, onClose, onShared }: { project: SkinProject; onClose: () => void; onShared: (message: string) => void }) {
  const [title, setTitle] = useState(project.name)
  const [description, setDescription] = useState(project.description)
  const [tags, setTags] = useState('')
  const [visibility, setVisibility] = useState('private')
  const [license, setLicense] = useState('remix')
  const [remix, setRemix] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function share() {
    setBusy(true); setError('')
    try {
      const result = await exportPackage(project)
      if (!result.check.ok) throw new Error('The skin didn’t pass the install check. Open Tools → Check Skin to see why.')
      const skin = await readSkinFile(result.bytes)
      await shareSkin(skin, { title, description, tags: tags.split(',').map(tag => tag.trim()).filter(Boolean), license, remix, visibility, version: '1.0.0', changelog: '' })
      onShared(visibility === 'private'
        ? `Saved “${title}” to the Exchange privately. Make it public any time from Creative Exchange → Creator Desk.`
        : `“${title}” is on the Creative Exchange ♡`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      setBusy(false)
    }
  }

  return <div className="sm-modal" onPointerDown={event => event.stopPropagation()}>
    <form className="sm-modal-box" role="dialog" aria-label="Share to the Creative Exchange" onSubmit={event => { event.preventDefault(); void share() }}>
      <h2>💅 Share to the Creative Exchange</h2>
      <p className="sm-hint">Other Elsewhere people can find your skin and wear it in one click. You need to be signed in to Elsewhere.</p>
      <label className="sm-field">Title<input value={title} maxLength={80} required onChange={event => setTitle(event.target.value)} /></label>
      <label className="sm-field">Description<textarea rows={3} maxLength={2000} value={description} onChange={event => setDescription(event.target.value)} /></label>
      <label className="sm-field">Aesthetic tags<input value={tags} placeholder="frutiger aero, kawaii stationery" onChange={event => setTags(event.target.value)} /></label>
      <label className="sm-field">Who can find it<select value={visibility} onChange={event => setVisibility(event.target.value)}>
        <option value="private">Private (only me)</option><option value="unlisted">Unlisted (link only)</option><option value="public">Public</option></select></label>
      <label className="sm-field">License<select value={license} onChange={event => setLicense(event.target.value)}>
        {Object.entries(LICENSES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="sm-check"><input type="checkbox" checked={remix} onChange={event => setRemix(event.target.checked)} /> Let others remix it (they must credit you)</label>
      {error && <p className="sm-hint" role="alert" style={{ color: '#b3264a' }}>{error}</p>}
      <div className="sm-actions">
        <button type="button" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" className="sm-app-primary" disabled={busy}>{busy ? 'Sharing…' : 'Share'}</button>
      </div>
    </form>
  </div>
}
