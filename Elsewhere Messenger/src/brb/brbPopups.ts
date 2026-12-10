// Elsewhere popups in brb.exe (DESIGN.md "Elsewhere popups"). Pure rules, so they're testable:
// - one toast after every save/share, rotating lines and never repeating the last one shown;
// - the third card gets the archive line;
// - "maybe later" silences every other moment (locked skin, shared link) for this visit, but
//   never the after-save toast;
// - signed-in people get friend/skin lines instead of sign-up lines.

export type ToastAction = 'signup' | 'set-status' | 'share-link' | 'media-player' | 'make-own' | 'archive' | null
export type BrbToast = { line: string; action: ToastAction; actionLabel?: string; moment: 'after-save' | 'locked-skin' | 'shared-link' }

const JOIN = { action: 'signup' as const, actionLabel: 'make a free account ✦' }

export const SIGNED_OUT_LINES: Omit<BrbToast, 'moment'>[] = [
  { line: 'card saved! want your @handle on the next one? make a free elsewhere account', ...JOIN },
  { line: "your friends can't nudge you if you're not on elsewhere…", ...JOIN },
  { line: 'elsewhere has a media player with skins like this one. just saying', ...JOIN },
  { line: 'elsewhere is a whole messenger, and it works on your phone. no download', ...JOIN },
]
export const ARCHIVE_LINE = "you've made 3 away messages. want them saved forever in your elsewhere archive?"

export const SIGNED_IN_LINES: Omit<BrbToast, 'moment'>[] = [
  { line: 'card saved ✦ set it as your status so your friends see it under your name', action: 'set-status', actionLabel: 'set as my status' },
  { line: 'elsewhere has a media player with skins like this one. just saying', action: 'media-player', actionLabel: 'open media player' },
  { line: 'Candy Pack, Dead Signal and Deadly Good are unlocked for you. try one on ✦', action: null },
  { line: 'send your friends your brb link so they know where u went', action: 'share-link', actionLabel: 'copy my link' },
]
export const ARCHIVE_LINE_MEMBER = "3 away messages and counting ✦ they're all saved in your archive"

export const LOCKED_SKIN_LINE = "this skin is for elsewhere members ✦ it's free"
export const SHARED_LINK_LINE = 'this away message was made on elsewhere, make your own ✦'

/** What this visit remembers. lastLine also persists across visits so the rotation carries on. */
export type PopupMemory = { lastLine: string | null; silenced: boolean }

export function afterSaveToast(memory: PopupMemory, signedIn: boolean, cardsMade: number): { toast: BrbToast; memory: PopupMemory } {
  if (cardsMade === 3) {
    const toast: BrbToast = signedIn
      ? { line: ARCHIVE_LINE_MEMBER, action: 'archive', actionLabel: 'open my archive', moment: 'after-save' }
      : { line: ARCHIVE_LINE, ...JOIN, moment: 'after-save' }
    return { toast, memory: { ...memory, lastLine: toast.line } }
  }
  const pool = signedIn ? SIGNED_IN_LINES : SIGNED_OUT_LINES
  const last = pool.findIndex(item => item.line === memory.lastLine)
  const next = pool[(last + 1) % pool.length]
  return { toast: { ...next, moment: 'after-save' }, memory: { ...memory, lastLine: next.line } }
}

export function momentToast(memory: PopupMemory, moment: 'locked-skin' | 'shared-link'): BrbToast | null {
  if (memory.silenced) return null
  return moment === 'locked-skin'
    ? { line: LOCKED_SKIN_LINE, ...JOIN, moment }
    : { line: SHARED_LINK_LINE, action: 'make-own', actionLabel: 'make my own ✦', moment }
}

export function maybeLater(memory: PopupMemory): PopupMemory {
  return { ...memory, silenced: true }
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>
const CARDS = 'elsewhere.brb.cards-made'
const LAST = 'elsewhere.brb.last-popup'
const browserStorage = (): StorageLike | undefined => { try { return globalThis.localStorage } catch { return undefined } }

/** Counts a made card (on this device) and returns the new total. */
export function bumpCardCount(storage: StorageLike | undefined = browserStorage()) {
  try {
    const next = (Number.parseInt(storage?.getItem(CARDS) || '0', 10) || 0) + 1
    storage?.setItem(CARDS, String(next))
    return next
  } catch { return 0 }
}
export function readLastPopup(storage: StorageLike | undefined = browserStorage()) {
  try { return storage?.getItem(LAST) || null } catch { return null }
}
export function saveLastPopup(line: string, storage: StorageLike | undefined = browserStorage()) {
  try { storage?.setItem(LAST, line) } catch { /* private mode: rotation restarts next visit */ }
}
