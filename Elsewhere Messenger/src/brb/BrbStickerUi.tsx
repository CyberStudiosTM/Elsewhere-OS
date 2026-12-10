import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { loadTreasures, treasureCategories, treasureUrl, type Treasure, type TreasureCategory } from '../services/webTreasures'
import { removeBackground } from '../studio/backgroundRemover'
import { CARD_SIZES, MAX_STICKERS, type CardFormat } from './brbCard'
import {
  canAddSticker, deleteMySticker, listMyStickers, newSticker, saveMySticker, stickerUrl, tidySticker, treasureCredit,
  type BrbSticker, type MySticker, type StickerSource,
} from './brbStickers'

// brb.exe stickers: the stage over the card preview (drag, pinch, corner resize), the Stickers step
// (Web Treasures + your own pictures) and the background remover for your pictures. Everything about
// your own pictures happens on this device.

function useStickerUrl(source: StickerSource) {
  const [state, setState] = useState<{ key: string; url: string | null }>({ key: '', url: null })
  const key = source.kind + ':' + source.id
  useEffect(() => {
    let alive = true
    void stickerUrl(source).then(url => { if (alive) setState({ key, url }) })
    return () => { alive = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return state.key === key ? state.url : null
}

type Gesture = { key: string; mode: 'move' | 'resize'; start: BrbSticker; points: Map<number, { x: number; y: number }>; origin: Map<number, { x: number; y: number }> }

/** Stickers over the card preview. Positions are card fractions, so the stage just uses percentages. */
export function StickerStage({ stickers, format, selected, onSelect, onChange }: {
  stickers: BrbSticker[]; format: CardFormat; selected: string | null
  onSelect: (key: string | null) => void; onChange: (next: BrbSticker[]) => void
}) {
  const stage = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const { width: W, height: H } = CARD_SIZES[format]

  const replace = (next: BrbSticker) => onChange(stickers.map(s => s.key === next.key ? tidySticker(next) : s))
  function down(event: ReactPointerEvent, sticker: BrbSticker, mode: Gesture['mode']) {
    event.stopPropagation()
    event.preventDefault()
    onSelect(sticker.key)
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    const point = { x: event.clientX, y: event.clientY }
    const g = gesture.current
    if (g && g.key === sticker.key && mode === 'move') {
      // Second finger: start a pinch from where things are now.
      g.points.set(event.pointerId, point)
      g.origin = new Map(g.points)
      g.start = sticker
      return
    }
    gesture.current = { key: sticker.key, mode, start: sticker, points: new Map([[event.pointerId, point]]), origin: new Map([[event.pointerId, point]]) }
  }
  function move(event: ReactPointerEvent) {
    const g = gesture.current, box = stage.current?.getBoundingClientRect()
    if (!g || !box || !g.points.has(event.pointerId)) return
    g.points.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const s = g.start
    if (g.points.size >= 2) {
      const [a, b] = [...g.points.values()], [a0, b0] = [...g.origin.values()]
      const scale = Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, Math.hypot(b0.x - a0.x, b0.y - a0.y))
      const turn = (Math.atan2(b.y - a.y, b.x - a.x) - Math.atan2(b0.y - a0.y, b0.x - a0.x)) * 180 / Math.PI
      replace({ ...s, w: s.w * scale, rotation: s.rotation + turn })
      return
    }
    const start = g.origin.get(event.pointerId)!
    if (g.mode === 'resize') {
      const cx = box.left + s.x * box.width, cy = box.top + s.y * box.height
      const ratio = Math.hypot(event.clientX - cx, event.clientY - cy) / Math.max(1, Math.hypot(start.x - cx, start.y - cy))
      replace({ ...s, w: s.w * ratio })
    } else replace({ ...s, x: s.x + (event.clientX - start.x) / box.width, y: s.y + (event.clientY - start.y) / box.height })
  }
  function up(event: ReactPointerEvent) {
    const g = gesture.current
    if (!g) return
    g.points.delete(event.pointerId)
    g.origin.delete(event.pointerId)
    if (!g.points.size) gesture.current = null
    else { const current = stickers.find(s => s.key === g.key); if (current) { g.start = current; g.origin = new Map(g.points) } }
  }

  return <div ref={stage} className="brb-stage-stickers">
    {stickers.map(sticker => <StageSticker key={sticker.key} sticker={sticker} selected={sticker.key === selected}
      style={{ left: `${(sticker.x - sticker.w / 2) * 100}%`, top: `${(sticker.y - sticker.w * W * sticker.aspect / H / 2) * 100}%`,
        width: `${sticker.w * 100}%`, height: `${sticker.w * W * sticker.aspect / H * 100}%`,
        transform: `rotate(${sticker.rotation}deg)${sticker.flip ? ' scaleX(-1)' : ''}` }}
      onDown={(event, mode) => down(event, sticker, mode)} onMove={move} onUp={up} />)}
  </div>
}

function StageSticker({ sticker, selected, style, onDown, onMove, onUp }: {
  sticker: BrbSticker; selected: boolean; style: CSSProperties
  onDown: (event: ReactPointerEvent, mode: Gesture['mode']) => void; onMove: (event: ReactPointerEvent) => void; onUp: (event: ReactPointerEvent) => void
}) {
  const url = useStickerUrl(sticker.source)
  return <div className={'brb-sticker' + (selected ? ' is-selected' : '')} style={style} role="button" tabIndex={0} aria-label="Sticker (drag to move)" aria-pressed={selected}
    onPointerDown={event => onDown(event, 'move')} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
    {url && <img src={url} alt="" draggable={false} />}
    {selected && <span className="brb-sticker-handle" aria-label="Resize" role="presentation"
      onPointerDown={event => onDown(event, 'resize')} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />}
  </div>
}

type Tab = 'treasures' | 'mine'

/** The Stickers step: pick Web Treasures or your own pictures, then edit the selected sticker. */
export function StickerPanel({ stickers, selected, onSelect, onChange }: {
  stickers: BrbSticker[]; selected: string | null; onSelect: (key: string | null) => void; onChange: (next: BrbSticker[]) => void
}) {
  const [tab, setTab] = useState<Tab>('treasures')
  const [treasures, setTreasures] = useState<Treasure[] | null>(null)
  const [mine, setMine] = useState<MySticker[] | null>(null)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<TreasureCategory | 'all'>('all')
  const [upload, setUpload] = useState<File | null>(null)
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  useEffect(() => { void loadTreasures().then(setTreasures, () => setTreasures([])) }, [])
  useEffect(() => { if (tab === 'mine' && !mine) void listMyStickers().then(setMine, () => setMine([])) }, [tab, mine])

  const term = search.trim().toLowerCase()
  const shown = useMemo(() => (treasures || [])
    .filter(t => (category === 'all' || t.category === category) && (!term || (t.name + ' ' + t.tags.join(' ') + ' ' + t.creator).toLowerCase().includes(term)))
    .slice(0, 150), [treasures, category, term])
  const byId = useMemo(() => new Map((treasures || []).map(t => [t.id, t])), [treasures])
  const current = stickers.find(s => s.key === selected) || null
  const full = !canAddSticker(stickers)

  function add(source: StickerSource, aspect: number) {
    if (full) return
    const sticker = newSticker(source, aspect, stickers.length)
    onChange([...stickers, sticker])
    onSelect(sticker.key)
  }
  const edit = (patch: Partial<BrbSticker>) => current && onChange(stickers.map(s => s.key === current.key ? tidySticker({ ...s, ...patch }) : s))
  const reorder = (by: number) => {
    if (!current) return
    const index = stickers.findIndex(s => s.key === current.key), next = [...stickers]
    const target = Math.max(0, Math.min(stickers.length - 1, index + by))
    next.splice(index, 1); next.splice(target, 0, current); onChange(next)
  }
  const credit = current?.source.kind === 'treasure' ? byId.get(current.source.id) : undefined

  return <section className="brb-step">
    <div className="brb-label">stickers <span className="brb-muted">({stickers.length}/{MAX_STICKERS}) · drag on the card to move, pinch or use the corner to resize</span></div>
    {current && <div className="brb-sticker-edit">
      <label className="brb-range">size<input type="range" min={4} max={90} value={Math.round(current.w * 100)} onChange={event => edit({ w: Number(event.target.value) / 100 })} /></label>
      <label className="brb-range">tilt<input type="range" min={-180} max={180} value={Math.round(current.rotation)} onChange={event => edit({ rotation: Number(event.target.value) })} /></label>
      <div className="brb-chips">
        <button type="button" onClick={() => edit({ flip: !current.flip })}>flip</button>
        <button type="button" onClick={() => reorder(1)}>forward</button>
        <button type="button" onClick={() => reorder(-1)}>back</button>
        <button type="button" onClick={() => { onChange(stickers.filter(s => s.key !== current.key)); onSelect(null) }}>delete</button>
      </div>
      {credit && treasureCredit(credit) && <small className="brb-muted">Web Treasure {treasureCredit(credit)}</small>}
    </div>}
    {full && <p className="brb-muted">a card can have up to {MAX_STICKERS} stickers.</p>}
    <div className="brb-chips" role="tablist" aria-label="Sticker source">
      <button type="button" role="tab" aria-selected={tab === 'treasures'} onClick={() => setTab('treasures')}>🌐 Web Treasures</button>
      <button type="button" role="tab" aria-selected={tab === 'mine'} onClick={() => setTab('mine')}>🖼️ my pictures</button>
    </div>
    {tab === 'treasures' ? <>
      <input className="brb-input" type="search" placeholder="search stickers" aria-label="Search Web Treasures" value={search} onChange={event => setSearch(event.target.value)} />
      <div className="brb-chips brb-chips-small">
        <button type="button" aria-pressed={category === 'all'} onClick={() => setCategory('all')}>all</button>
        {(Object.keys(treasureCategories) as TreasureCategory[]).map(id => <button key={id} type="button" aria-pressed={category === id} onClick={() => setCategory(id)}>{treasureCategories[id].toLowerCase()}</button>)}
      </div>
      <div className="brb-sticker-grid">
        {treasures === null ? <p className="brb-muted">loading…</p> : !shown.length ? <p className="brb-muted">no stickers match.</p>
          : shown.map(t => <button key={t.id} type="button" disabled={full} title={treasureCredit(t)} aria-label={'Web Treasure ' + treasureCredit(t)}
            onClick={() => add({ kind: 'treasure', id: t.id }, t.height / t.width)}><img src={treasureUrl(t)} alt="" loading="lazy" /></button>)}
      </div>
    </> : <>
      <p className="brb-muted">your pictures stay on this device. they only leave it inside a card you save or share.</p>
      <button type="button" className="brb-primary" disabled={full} onClick={() => fileInput.current?.click()}>+ add a picture…</button>
      <input ref={fileInput} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif" onChange={event => {
        const file = event.target.files?.[0]; event.target.value = ''
        if (file) { setError(''); setUpload(file) }
      }} />
      <div className="brb-sticker-grid">
        {mine === null ? <p className="brb-muted">loading…</p> : !mine.length ? <p className="brb-muted">no pictures yet.</p>
          : mine.map(item => <MineTile key={item.id} item={item} disabled={full} onAdd={() => add({ kind: 'mine', id: item.id }, item.height / item.width)}
            onDelete={() => void deleteMySticker(item.id).then(() => setMine(list => list?.filter(x => x.id !== item.id) ?? null))} />)}
      </div>
    </>}
    {error && <p className="brb-error" role="alert">{error}</p>}
    {upload && <CutoutDialog file={upload} onCancel={() => setUpload(null)} onError={message => { setUpload(null); setError(message) }}
      onDone={item => { setUpload(null); setMine(list => [item, ...(list || [])]); add({ kind: 'mine', id: item.id }, item.height / item.width) }} />}
  </section>
}

function MineTile({ item, disabled, onAdd, onDelete }: { item: MySticker; disabled: boolean; onAdd: () => void; onDelete: () => void }) {
  const url = useStickerUrl({ kind: 'mine', id: item.id })
  return <span className="brb-mine-tile">
    <button type="button" disabled={disabled} aria-label="Add my picture" onClick={onAdd}>{url && <img src={url} alt="" />}</button>
    <button type="button" className="brb-mine-x" aria-label="Delete this picture" onClick={onDelete}>✕</button>
  </span>
}

const MAX_SIDE = 900
/** Photos get scaled down first so the background remover stays quick. GIFs keep every frame. */
async function prepare(file: File): Promise<Blob> {
  if (file.size > 12 * 1024 * 1024) throw new Error('That picture is too big (12 MB max).')
  if (file.type === 'image/gif') return file
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  if (scale === 1 && file.type === 'image/png') { bitmap.close(); return file }
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)))
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.convertToBlob({ type: 'image/png' })
}

function CutoutDialog({ file, onCancel, onDone, onError }: { file: File; onCancel: () => void; onDone: (item: MySticker) => void; onError: (message: string) => void }) {
  const [source, setSource] = useState<{ blob: Blob; url: string; width: number; height: number } | null>(null)
  const [tolerance, setTolerance] = useState(34)
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null)
  const [picking, setPicking] = useState(false)
  const [everywhere, setEverywhere] = useState(false)
  const [result, setResult] = useState<{ blob: Blob; url: string; cleared: number; key: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const settings = JSON.stringify([tolerance, point, everywhere])

  useEffect(() => {
    let alive = true, url = ''
    void prepare(file).then(async blob => {
      const bitmap = await createImageBitmap(blob)
      url = URL.createObjectURL(blob)
      if (alive) setSource({ blob, url, width: bitmap.width, height: bitmap.height })
      bitmap.close()
    }).catch(cause => { if (alive) onError(cause instanceof Error ? cause.message : 'That picture couldn’t be opened.') })
    return () => { alive = false; if (url) URL.revokeObjectURL(url) }
  }, [file]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!source) return
    let alive = true, url = ''
    const timer = window.setTimeout(() => void removeBackground(source.blob, { tolerance, everywhere, ...(point ? { point } : {}) }).then(out => {
      url = URL.createObjectURL(out.blob)
      if (alive) setResult({ blob: out.blob, url, cleared: out.cleared, key: settings })
    }).catch(() => { if (alive) onError('The background couldn’t be removed from that picture.') }), 180)
    return () => { alive = false; window.clearTimeout(timer); if (url) URL.revokeObjectURL(url) }
  }, [source, settings]) // eslint-disable-line react-hooks/exhaustive-deps

  async function keep(blob: Blob) {
    if (!source || saving) return
    setSaving(true)
    try { onDone(await saveMySticker(blob, source.width, source.height)) } catch { onError('Your sticker couldn’t be saved on this device.') }
  }

  return <div className="brb-modal" role="dialog" aria-modal="true" aria-label="Remove the background">
    <div className="brb-modal-box">
      <h2>remove the background</h2>
      {!source ? <p className="brb-muted">opening…</p> : <>
        <div className="brb-cutout">
          <figure>
            <img src={source.url} alt="Before" className={picking ? 'is-picking' : ''} onClick={event => {
              if (!picking) return
              const r = event.currentTarget.getBoundingClientRect()
              setPoint({ x: (event.clientX - r.left) / r.width * source.width, y: (event.clientY - r.top) / r.height * source.height })
              setPicking(false)
            }} />
            <figcaption>before</figcaption>
          </figure>
          <figure className="brb-checker">
            {result && <img src={result.url} alt="After" />}
            <figcaption>{result?.key === settings ? 'after' : 'working…'}</figcaption>
          </figure>
        </div>
        <label className="brb-range">how much to remove<input type="range" min={0} max={120} value={tolerance} onChange={event => setTolerance(Number(event.target.value))} /></label>
        <div className="brb-chips">
          <button type="button" aria-pressed={picking} onClick={() => setPicking(!picking)}>{picking ? 'tap the color in “before”…' : 'tap the color to remove'}</button>
          {point && <button type="button" onClick={() => setPoint(null)}>use the edge color</button>}
          <label className="brb-check"><input type="checkbox" checked={everywhere} onChange={event => setEverywhere(event.target.checked)} /> remove it everywhere</label>
        </div>
        <p className="brb-muted">works best on graphics, screenshots and photos on a plain wall. it all happens on this device.</p>
      </>}
      <div className="brb-chips">
        <button type="button" className="brb-primary" disabled={!result || result.key !== settings || saving} onClick={() => result && void keep(result.blob)}>use as sticker</button>
        <button type="button" disabled={!source || saving} onClick={() => source && void keep(source.blob)}>use without removing</button>
        <button type="button" onClick={onCancel}>cancel</button>
      </div>
    </div>
  </div>
}
