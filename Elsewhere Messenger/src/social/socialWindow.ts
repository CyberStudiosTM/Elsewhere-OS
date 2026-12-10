import { isTauri } from '@tauri-apps/api/core'
import { emitTo, listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { WebviewWindow } from '@tauri-apps/api/webviewWindow'

// Elsewhere social (Home, Feed, Forums, Journal, Notifications, Profiles) in the desktop app: one
// window ("elsewhere-social") that shows the same pages as elsewhereos.online/app/community.html.
export const SOCIAL_LABEL = 'elsewhere-social'
const NAVIGATE = 'elsewhere:social:navigate'
export function isSocialWindow() {
  return isTauri() && getCurrentWindow().label === SOCIAL_LABEL
}

let opening = false
/** Opens (or focuses) the social window at a page, e.g. 'feed=', 'people=cyberthreed', 'journal='. */
export async function openSocial(query = 'feed=') {
  if (!isTauri()) { location.href = (import.meta.env.DEV ? '?web=1&' : import.meta.env.BASE_URL + 'community.html?') + query; return }
  if (isSocialWindow()) { location.search = '?' + query; return }
  // Only the main window may create windows: others ask it.
  if (getCurrentWindow().label !== 'main') { await emitTo('main', 'elsewhere:toolbar-action', { kind: 'social', query }); return }
  if (opening) return
  opening = true
  try {
    const existing = await WebviewWindow.getByLabel(SOCIAL_LABEL)
    if (existing) {
      await emitTo(SOCIAL_LABEL, NAVIGATE, query).catch(() => {})
      await existing.unminimize().catch(() => {})
      await existing.setFocus().catch(() => {})
      return
    }
    const win = new WebviewWindow(SOCIAL_LABEL, {
      url: 'index.html?' + query, title: 'Elsewhere', width: 1180, height: 820, minWidth: 360, minHeight: 480,
      center: true, resizable: true, maximizable: true, minimizable: true, closable: true, focus: true,
    })
    await win.once('tauri://error', event => { console.error('Elsewhere social window error', event.payload) })
  } finally { opening = false }
}

/** Inside the social window: other windows can send us to a page. */
export function watchSocialNavigation() {
  if (!isSocialWindow()) return () => {}
  let stop: (() => void) | undefined
  let done = false
  void listen<string>(NAVIGATE, ({ payload }) => { if (typeof payload === 'string') location.search = '?' + payload })
    .then(off => { if (done) off(); else stop = off }).catch(console.error)
  return () => { done = true; stop?.() }
}

/** Brings the Messenger buddy list to the front (from the social window). */
export async function focusMessenger() {
  const main = await WebviewWindow.getByLabel('main')
  await main?.unminimize().catch(() => {})
  await main?.show().catch(() => {})
  await main?.setFocus().catch(() => {})
}
