import { isTauri } from '@tauri-apps/api/core'
import { emit, emitTo, listen } from '@tauri-apps/api/event'

// App-wide events that work in both builds.
// Desktop: Tauri events (between windows and from Rust).
// Elsewhere Web: everything lives in one page, so the same event names travel as window events.

/** Listens for an app event. Returns a stop function. */
export function onAppEvent<T>(name: string, handler: (payload: T) => void): () => void {
  if (!isTauri()) {
    const local = (event: Event) => handler((event as CustomEvent<T>).detail)
    window.addEventListener(name, local)
    return () => window.removeEventListener(name, local)
  }
  let stopped = false
  let stopTauri: (() => void) | undefined
  void listen<T>(name, event => handler(event.payload))
    .then(stop => { if (stopped) stop(); else stopTauri = stop })
    .catch(() => {})
  return () => { stopped = true; stopTauri?.() }
}

/** Sends an app event to every window (desktop) or to this page (web). */
export async function emitAppEvent(name: string, payload?: unknown) {
  if (isTauri()) return emit(name, payload)
  window.dispatchEvent(new CustomEvent(name, { detail: payload }))
}

/** Sends an app event to one desktop window; on the web the page itself is every window. */
export async function emitAppEventTo(target: string, name: string, payload?: unknown) {
  if (isTauri()) return emitTo(target, name, payload)
  window.dispatchEvent(new CustomEvent(name, { detail: payload }))
}
