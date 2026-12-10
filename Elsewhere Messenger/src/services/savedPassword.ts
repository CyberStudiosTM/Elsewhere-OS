import { useEffect, useRef, useState } from 'react'
import { canRememberPassword, forgetSavedPassword, readSavedPassword, saveSignInPassword } from './connectedClient'

// Only the on/off choice lives in localStorage. The password itself stays in the OS credential vault.
const CHOICE = 'elsewhere.rememberPassword.v1'

export function readRememberChoice(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage) {
  try { return storage?.getItem(CHOICE) === '1' } catch { return false }
}
export function writeRememberChoice(on: boolean, storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined = globalThis.localStorage) {
  try { if (on) storage?.setItem(CHOICE, '1'); else storage?.removeItem(CHOICE) } catch { /* storage blocked: the choice just isn't kept */ }
}

/**
 * "Remember my password" for the sign-in screen. While `showing` is true and the box is ticked,
 * the saved email and password are filled in. After a successful sign-in, call `afterSignIn`.
 */
export function useSavedPassword(showing: boolean, fill: (email: string, password: string) => void) {
  const available = canRememberPassword()
  const [remember, setRemember] = useState(() => available && readRememberChoice())
  const fillRef = useRef(fill)
  useEffect(() => { fillRef.current = fill })

  useEffect(() => {
    if (!available || !remember || !showing) return
    let alive = true
    void readSavedPassword().then(saved => { if (alive && saved) fillRef.current(saved.email, saved.password) }).catch(() => {})
    return () => { alive = false }
  }, [available, remember, showing])

  function toggle(on: boolean) {
    setRemember(on)
    writeRememberChoice(on)
    if (!on) void forgetSavedPassword().catch(() => {})
  }
  async function afterSignIn(email: string, password: string) {
    if (!available || !remember || !email.trim() || !password) return
    await saveSignInPassword(email, password).catch(() => {})
  }
  return { available, remember, toggle, afterSignIn }
}

/** Elsewhere Web: after signing in, land on the Home feed (Messenger is one click away in its menu). */
export async function openWebHomeFeed() {
  const { openSocial } = await import('../social/socialWindow')
  await openSocial('feed=')
}
