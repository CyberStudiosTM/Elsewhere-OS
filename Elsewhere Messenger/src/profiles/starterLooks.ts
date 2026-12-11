import type { ProfileDoc, ProfileTheme } from './profileRender'

/** The starter gallery: ready-made profile looks. Each sets the layout, colors and a look (.ep-look-<id> styling in
 *  profileRender.css). The person's own picture, words, song, Top 8 and guestbook fill in live, and everything
 *  stays editable in Quick Customize. Thumbnails live in public/starters/<id>.webp. */
export type StarterLook = { id: string; name: string; vibe: string; layout: ProfileDoc['layout']; theme: ProfileTheme }

export const STARTER_LOOKS: StarterLook[] = [
  { id: 'classic-aero', name: 'Classic Aero', vibe: 'glossy sky-blue Elsewhere, like the sign-up page', layout: 'classic',
    theme: { bg: '#7cc9f3', panel: '#f6fbff', ink: '#1b3048', accent: '#62c23d', heading: '#2f72b8', font: 'Tahoma', pattern: 'elsewhaero', look: 'classic-aero' } },
  { id: 'y2k-ransom', name: 'Y2K Ransom', vibe: 'tabloid cut-outs, bursts and bold black frames', layout: 'classic',
    theme: { bg: '#ffe600', panel: '#ffffff', ink: '#111111', accent: '#ff4fb0', heading: '#e8101e', font: 'Arial', pattern: 'none', look: 'y2k-ransom' } },
  { id: 'myspace-angel', name: 'MySpace Angel', vibe: 'glitter, sparkles and pure 2006 energy', layout: 'classic',
    theme: { bg: '#ffe8f6', panel: '#fffafd', ink: '#7a2b5c', accent: '#ff7ac0', heading: '#ff5fae', font: 'Tahoma', pattern: 'none', look: 'myspace-angel' } },
  { id: 'bubblegum-bloodbath', name: 'Bubblegum Bloodbath', vibe: 'pink, sweet and a little bit horror', layout: 'classic',
    theme: { bg: '#ffd3ea', panel: '#ffffff', ink: '#4a0b22', accent: '#c3102f', heading: '#ff4fa3', font: 'Verdana', pattern: 'none', look: 'bubblegum-bloodbath' } },
  { id: 'dead-signal', name: 'Dead Signal', vibe: 'dark, glitchy, green-on-black terminal', layout: 'classic',
    theme: { bg: '#050805', panel: '#0a120a', ink: '#b6ffb0', accent: '#39ff14', heading: '#39ff14', font: 'Lucida Console', pattern: 'none', look: 'dead-signal' } },
  { id: 'frutiger-dream', name: 'Frutiger Dreamscape', vibe: 'bubbles, water and bright aero grass', layout: 'original',
    theme: { bg: '#7fd4ff', panel: '#ffffff', ink: '#0a3a5c', accent: '#3fae2e', heading: '#1a8fd6', font: 'Segoe UI', pattern: 'none', look: 'frutiger-dream' } },
  { id: 'pastel-kawaii', name: 'Pastel Kawaii', vibe: 'soft, sticker-heavy and Pixel Doll cute', layout: 'classic',
    theme: { bg: '#f3ecff', panel: '#ffffff', ink: '#5b4a7a', accent: '#ffc8e1', heading: '#b06fd8', font: 'Trebuchet MS', pattern: 'none', look: 'pastel-kawaii' } },
  { id: 'scene-kid', name: 'Scene Kid', vibe: 'neon, zebra, checkers and 2008 emo', layout: 'classic',
    theme: { bg: '#111111', panel: '#1a1a1a', ink: '#ffffff', accent: '#39ff14', heading: '#ff2fa0', font: 'Verdana', pattern: 'none', look: 'scene-kid' } },
  { id: 'star-grunge', name: 'Star Grunge', vibe: 'black + hot pink, numbered sections, hazard stripes and stars', layout: 'classic',
    theme: { bg: '#0d0d0d', panel: '#141414', ink: '#ffffff', accent: '#ff4fa8', heading: '#ff9fd2', font: 'Arial', pattern: 'none', look: 'star-grunge' } },
]

/** Puts a starter look on a profile, keeping everything the person already wrote. */
export function applyStarterLook<T extends Pick<ProfileDoc, 'layout' | 'theme'>>(doc: T, look: StarterLook): T {
  return { ...doc, layout: look.layout, theme: { ...look.theme } }
}

export const starterThumb = (id: string) => `/starters/${id}.webp`
