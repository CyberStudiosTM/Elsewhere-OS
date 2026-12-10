import { describe, expect, it } from 'vitest'
import classic from '../App.tsx?raw'
import deadSignal from '../skins/dead-signal/DeadSignal.tsx?raw'
import { readRememberChoice, writeRememberChoice } from '../services/savedPassword'

function memory() {
  const map = new Map<string, string>()
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k), map }
}

describe('remember my password', () => {
  it('stores only the on/off choice, never the password', () => {
    const store = memory()
    expect(readRememberChoice(store)).toBe(false)
    writeRememberChoice(true, store)
    expect(readRememberChoice(store)).toBe(true)
    expect([...store.map.values()]).toEqual(['1'])
    writeRememberChoice(false, store)
    expect(readRememberChoice(store)).toBe(false)
    expect(store.map.size).toBe(0)
  })
  it('survives storage that throws', () => {
    const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') }, removeItem: () => { throw new Error('blocked') } }
    expect(readRememberChoice(broken)).toBe(false)
    expect(() => writeRememberChoice(true, broken)).not.toThrow()
  })
  it('both sign-in screens use a working checkbox, not a disabled placeholder', () => {
    for (const text of [classic, deadSignal]) {
      expect(text).toContain('savedPassword.toggle(')
      expect(text).not.toMatch(/<input type="checkbox" disabled \/>\s*Remember my password/)
    }
  })
})
