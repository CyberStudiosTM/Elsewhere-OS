import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { fitMainWindowToShell, restoreMainWindowAfterShell } from '../services/nativeWindows'
import type { AssetRef, SkinShell } from './schema'

// Device shells (Elsewhaero Signature skins): the buddy list sits inside a 3D device frame.
// The frame art has see-through screen holes, so it is laid ON TOP of the buddy list and never takes clicks;
// the buddy list itself is sized to the first hole. Extra holes show a glossy idle screen for now.
// In the desktop app the main window becomes the device: it takes the frame's size, loses its shadow,
// and you drag it by the frame. In the browser preview the frame simply hugs the buddy list.

const ATTR = 'data-ew-shell'
const LAYER = 'ew-skin-shell'
const STYLE_ID = 'ew-skin-shell-style'

function shellCss(shell: SkinShell) {
  const [top, right, bottom, left] = shell.inset
  const [width, height] = shell.size || [0, 0]
  const screenW = width - left - right, screenH = height - top - bottom
  const radius = shell.radius ?? 12
  const on = `html[${ATTR}]`
  return `
${on} .em-buddy-window { width: ${screenW}px !important; height: ${screenH}px !important; flex: 0 0 ${screenW}px !important;
  margin: ${top}px ${right}px ${bottom}px ${left}px !important; overflow: visible !important; border-radius: ${radius}px !important; box-shadow: none !important; }
/* The buddy list fits its screen: the groups take the space that's left and scroll inside it. */
${on} .em-buddy-window { display: flex !important; flex-direction: column !important; }
${on} .em-buddy-window > .em-groups { flex: 1 1 auto !important; height: auto !important; min-height: 0 !important; max-height: none !important; overflow-y: auto !important; }
${on} .${LAYER} { position: absolute; left: -${left}px; top: -${top}px; width: ${width}px; height: ${height}px; z-index: 60; pointer-events: none; user-select: none; }
${on} .${LAYER} > img { position: absolute; inset: 0; width: 100%; height: 100%; }
${on} .${LAYER} > .ew-shell-screen { position: absolute; display: grid; place-content: center; gap: 6px; text-align: center; border-radius: ${radius}px;
  background: radial-gradient(120% 90% at 30% 10%, #ffffff 0%, #eef6ff 45%, #d8e9fb 100%); box-shadow: inset 0 2px 10px rgba(255,255,255,.9), inset 0 -18px 40px rgba(120,170,230,.25);
  font: 600 14px "Segoe UI", Tahoma, sans-serif; color: #5d6f93; }
${on} .${LAYER} > .ew-shell-screen b { font-size: 26px; color: #8fb6e8; }
/* Desktop app: the window is the device, see-through around the frame. */
${on}:has(.em-native-buddy), ${on}:has(.em-native-buddy) body, ${on}:has(.em-native-buddy) #root, ${on} .em-app.em-native-buddy { background: transparent !important; }
${on} .em-native-buddy .em-buddy-window { position: absolute !important; left: ${left}px !important; top: ${top}px !important; margin: 0 !important; }
`
}

function layerFor(shell: SkinShell, art: string) {
  const layer = document.createElement('div')
  layer.className = LAYER
  layer.setAttribute('aria-hidden', 'true')
  for (const box of shell.screens || []) {
    const screen = document.createElement('div')
    screen.className = 'ew-shell-screen'
    screen.style.cssText = `left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px`
    screen.innerHTML = '<b>♡</b><span>double-click a buddy to chat</span>'
    layer.appendChild(screen)
  }
  const image = document.createElement('img')
  image.src = art; image.alt = ''; image.draggable = false
  layer.appendChild(image)
  return layer
}

const isMainDesktopWindow = () => isTauri() && getCurrentWindow().label === 'main' && !!document.querySelector('.em-native-buddy')

/** Wears a device shell around every buddy list in this window. Returns a function that takes it off. */
export function mountShell(shell: SkinShell | undefined, urlFor: (asset: AssetRef) => string | undefined): () => void {
  const root = document.documentElement
  const remove = () => { document.querySelectorAll('.' + LAYER).forEach(node => node.remove()); root.removeAttribute(ATTR); document.getElementById(STYLE_ID)?.remove() }
  remove()
  const art = shell && urlFor(shell.trim)
  if (!shell || !art || !shell.size) return () => {}
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = shellCss(shell)
  document.head.appendChild(style)
  root.setAttribute(ATTR, '')

  const apply = () => document.querySelectorAll<HTMLElement>('.em-buddy-window').forEach(win => {
    if (!win.querySelector(`:scope > .${LAYER}`)) win.appendChild(layerFor(shell, art))
  })
  apply()
  let queued = 0
  const observer = new MutationObserver(records => {
    if (records.every(record => [...record.addedNodes, ...record.removedNodes].every(node => node instanceof HTMLElement && node.classList.contains(LAYER)))) return
    if (!queued) queued = requestAnimationFrame(() => { queued = 0; apply() })
  })
  observer.observe(document.body, { childList: true, subtree: true })

  // Desktop app: the main window becomes the device, and the frame is its handle.
  const desktop = isMainDesktopWindow()
  const drag = (event: MouseEvent) => {
    if (event.button !== 0 || !(event.target instanceof Element) || event.target.closest('.em-buddy-window, [role="menu"], [role="dialog"], button, input, select, textarea, a')) return
    void getCurrentWindow().startDragging().catch(() => {})
  }
  if (desktop) {
    void fitMainWindowToShell(shell.size[0], shell.size[1]).catch(() => {})
    window.addEventListener('mousedown', drag)
  }
  return () => {
    observer.disconnect(); if (queued) cancelAnimationFrame(queued); remove()
    if (desktop) { window.removeEventListener('mousedown', drag); void restoreMainWindowAfterShell().catch(() => {}) }
  }
}
