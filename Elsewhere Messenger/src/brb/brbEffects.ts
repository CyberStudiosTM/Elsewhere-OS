// Text effects for away messages. Three change the words themselves (and carry over to "copy text");
// glitter and wavy are drawn on the card. Glitter and wavy are the account "extra effects".

export type BrbEffect = 'none' | 'tildes' | 'alternate' | 'xxx' | 'glitter' | 'wavy'

export const BRB_EFFECTS: { id: BrbEffect; label: string; free: boolean }[] = [
  { id: 'none', label: 'plain', free: true },
  { id: 'tildes', label: '~*tildes*~', free: true },
  { id: 'alternate', label: 'aLtErNaTe', free: true },
  { id: 'xxx', label: 'xXx', free: true },
  { id: 'glitter', label: 'glitter', free: false },
  { id: 'wavy', label: 'wavy', free: false },
]

export const AWAY_ICONS = ['🌙', '☕', '🎧', '💔', '💀', '🔪', '✨', '💿'] as const

export function isEffectLocked(effect: BrbEffect, signedIn: boolean) {
  return !signedIn && !(BRB_EFFECTS.find(item => item.id === effect)?.free ?? true)
}

export function asEffect(value: unknown): BrbEffect {
  return BRB_EFFECTS.some(item => item.id === value) ? value as BrbEffect : 'none'
}

/** aLtErNaTe: letters alternate lower/upper, starting lower; spaces and symbols don't count. */
export function alternateCase(text: string) {
  let upper = false
  return Array.from(text).map(char => {
    if (char.toLowerCase() === char.toUpperCase()) return char
    const next = upper ? char.toUpperCase() : char.toLowerCase()
    upper = !upper
    return next
  }).join('')
}

/** The message as it should read with this effect (what the card shows and "copy text" copies). */
export function applyTextEffect(text: string, effect: BrbEffect) {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return clean
  if (effect === 'tildes') return /^~\*/.test(clean) && /\*~$/.test(clean) ? clean : `~*${clean}*~`
  if (effect === 'alternate') return alternateCase(clean)
  if (effect === 'xxx') return /^xXx\b/.test(clean) && /\bxXx$/.test(clean) ? clean : `xXx ${clean} xXx`
  return clean
}

/** Vertical offset for character i of a wavy line. */
export function wavyOffset(index: number, fontSize: number) {
  return Math.sin(index * 0.55) * fontSize * 0.12
}
