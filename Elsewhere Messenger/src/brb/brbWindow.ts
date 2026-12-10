import { isTauri } from '@tauri-apps/api/core'
import { WebviewWindow } from '@tauri-apps/api/webviewWindow'
import { BRB_LABEL } from './brbCloud'

// brb.exe opens in its own window on desktop (like the Media Player) and in a new tab on the web.
let opening = false
export async function openBrb() {
  if (!isTauri()) { window.open(`${import.meta.env.BASE_URL}?brb`, '_blank', 'noopener'); return }
  if (opening) return
  opening = true
  try {
    const existing = await WebviewWindow.getByLabel(BRB_LABEL)
    if (existing) { await existing.unminimize().catch(() => {}); await existing.setFocus().catch(() => {}); return }
    const win = new WebviewWindow(BRB_LABEL, {
      url: 'index.html?brb=1', title: 'brb.exe', width: 980, height: 760, minWidth: 380, minHeight: 560,
      center: true, decorations: false, resizable: true, maximizable: true, minimizable: true, closable: true, focus: true,
    })
    await win.once('tauri://error', event => { console.error('brb.exe window error', event.payload) })
  } finally { opening = false }
}
