// The official Elsewhere Media Player skins: Cyber's approved designs, cut from the official
// board, with Elsewhere's real controls placed on the art. Positions are in the art's own
// pixels (1×); the player scales them with the art. Every control is always present (Cyber,
// 2026-11-27: skins change art and positions only).

export type Control = 'play' | 'prev' | 'next' | 'stop' | 'shuffle' | 'repeat' | 'library' | 'like' | 'minimize' | 'close' | 'mute'
export type Box = { x: number; y: number; w: number; h: number }
export type Hotspot = { control: Control; x: number; y: number; r: number }
export type DisplayStyle = 'stack' | 'row' | 'lcd'
export type MusicSkin = {
  id: string
  name: string
  blurb: string
  art: string
  width: number
  height: number
  display: Box & { style: DisplayStyle; radius: number }
  visualizer: Box & { style: 'bars' | 'wave' | 'bubbles'; behind?: boolean }
  hotspots: Hotspot[]
  /** A volume slider drawn on the art (Liquid Radio). */
  volume?: { x: number; y: number; w: number }
  /** A spinning shine over the art (DreamDisc's disc). */
  spin?: { x: number; y: number; rx: number; ry: number }
  accent: string
}

const url = (name: string) => `/media-skins/${name}@2x.webp`

export const MUSIC_SKINS: MusicSkin[] = [
  {
    id: 'bubble', name: 'Bubble Machine', blurb: 'A luminous, spherical player with music-reactive bubbles.', art: url('music-bubble'), width: 439, height: 422,
    display: { x: 148, y: 79, w: 154, h: 182, style: 'stack', radius: 22 },
    visualizer: { x: 132, y: 263, w: 196, h: 40, style: 'bubbles' },
    hotspots: [
      { control: 'shuffle', x: 80, y: 322, r: 16 }, { control: 'prev', x: 148, y: 352, r: 22 }, { control: 'play', x: 223, y: 352, r: 34 },
      { control: 'next', x: 298, y: 352, r: 22 }, { control: 'repeat', x: 362, y: 322, r: 16 },
      { control: 'minimize', x: 312, y: 77, r: 11 }, { control: 'close', x: 345, y: 77, r: 11 },
    ],
    accent: '#7fe0ff',
  },
  {
    id: 'butterfly', name: 'Butterfly Frequency', blurb: 'A graceful winged player with animated wings and dual visualizers.', art: url('music-butterfly'), width: 576, height: 404,
    display: { x: 244, y: 88, w: 98, h: 146, style: 'stack', radius: 30 },
    visualizer: { x: 240, y: 238, w: 106, h: 40, style: 'bars' },
    hotspots: [
      { control: 'shuffle', x: 97, y: 288, r: 18 }, { control: 'prev', x: 234, y: 317, r: 18 }, { control: 'play', x: 291, y: 318, r: 28 },
      { control: 'next', x: 349, y: 317, r: 18 }, { control: 'repeat', x: 477, y: 289, r: 18 }, { control: 'library', x: 449, y: 328, r: 16 },
      { control: 'minimize', x: 494, y: 48, r: 11 }, { control: 'close', x: 527, y: 48, r: 11 },
    ],
    accent: '#a8ff6a',
  },
  {
    id: 'dreamdisc', name: 'DreamDisc', blurb: 'A modern tribute to portable CD players, with a spinning disc.', art: url('music-dreamdisc'), width: 428, height: 398,
    display: { x: 80, y: 247, w: 288, h: 62, style: 'lcd', radius: 12 },
    visualizer: { x: 268, y: 253, w: 94, h: 50, style: 'bars' },
    hotspots: [
      { control: 'stop', x: 96, y: 347, r: 16 }, { control: 'prev', x: 149, y: 351, r: 20 }, { control: 'play', x: 216, y: 351, r: 30 },
      { control: 'next', x: 286, y: 351, r: 20 }, { control: 'library', x: 341, y: 347, r: 16 },
    ],
    spin: { x: 211, y: 179, rx: 146, ry: 52 },
    accent: '#c6b6f3',
  },
  {
    id: 'liquid', name: 'Liquid Radio', blurb: 'A flowing, water-inspired player with a living waveform.', art: url('music-liquid'), width: 728, height: 278,
    display: { x: 96, y: 66, w: 246, h: 92, style: 'row', radius: 16 },
    visualizer: { x: 350, y: 68, w: 300, h: 96, style: 'wave' },
    hotspots: [
      { control: 'shuffle', x: 85, y: 197, r: 16 }, { control: 'library', x: 130, y: 197, r: 15 }, { control: 'prev', x: 262, y: 197, r: 21 },
      { control: 'play', x: 338, y: 197, r: 32 }, { control: 'next', x: 413, y: 197, r: 21 }, { control: 'mute', x: 535, y: 197, r: 13 },
      { control: 'repeat', x: 645, y: 197, r: 15 }, { control: 'minimize', x: 617, y: 54, r: 11 }, { control: 'close', x: 650, y: 54, r: 11 },
    ],
    volume: { x: 552, y: 197, w: 50 },
    accent: '#4fd8ff',
  },
  {
    id: 'garden', name: 'Glass Garden', blurb: 'A whimsical glass stereo with living plants and soft light.', art: url('music-garden'), width: 757, height: 312,
    display: { x: 214, y: 158, w: 340, h: 74, style: 'row', radius: 14 },
    visualizer: { x: 346, y: 76, w: 212, h: 74, style: 'bars', behind: true },
    hotspots: [
      { control: 'shuffle', x: 226, y: 263, r: 16 }, { control: 'prev', x: 306, y: 263, r: 20 }, { control: 'play', x: 379, y: 263, r: 30 },
      { control: 'next', x: 451, y: 263, r: 20 }, { control: 'repeat', x: 527, y: 263, r: 16 },
      { control: 'minimize', x: 547, y: 62, r: 11 }, { control: 'close', x: 579, y: 62, r: 11 },
    ],
    accent: '#9bf05a',
  },
  // Head skins (2026-11-28): Cyber's own head photos with the player built onto them.
  {
    id: 'head-dead-doll', name: 'Dead Doll', blurb: "A pink chrome screen set into Cyber’s forehead, with speakers on the pigtails.", art: url('music-head-dead-doll'), width: 385, height: 560,
    display: { x: 131, y: 160, w: 131, h: 50, style: 'row', radius: 6 },
    visualizer: { x: 133, y: 212, w: 127, h: 8, style: 'bars' },
    hotspots: [{ control: 'shuffle', x: 138, y: 235, r: 10 }, { control: 'prev', x: 166, y: 235, r: 11 }, { control: 'play', x: 196, y: 236, r: 15 }, { control: 'next', x: 228, y: 235, r: 11 }, { control: 'repeat', x: 256, y: 235, r: 10 }, { control: 'minimize', x: 240, y: 154, r: 10 }, { control: 'close', x: 256, y: 154, r: 10 }],
    accent: '#ff6fb2',
  },
  {
    id: 'head-crosshair', name: 'Crosshair', blurb: "Tap the crosshair on the forehead to play; the temples skip tracks and the screen hangs like a pendant.", art: url('music-head-crosshair'), width: 363, height: 578,
    display: { x: 84, y: 451, w: 196, h: 58, style: 'row', radius: 7 },
    visualizer: { x: 86, y: 512, w: 192, h: 22, style: 'wave' },
    hotspots: [{ control: 'play', x: 191, y: 224, r: 18 }, { control: 'prev', x: 102, y: 228, r: 12 }, { control: 'next', x: 281, y: 228, r: 12 }, { control: 'stop', x: 95, y: 553, r: 10 }, { control: 'shuffle', x: 182, y: 556, r: 10 }, { control: 'repeat', x: 269, y: 553, r: 10 }, { control: 'minimize', x: 257, y: 441, r: 10 }, { control: 'close', x: 276, y: 441, r: 10 }],
    accent: '#bfe4ff',
  },
  {
    id: 'head-blank-slate', name: 'Blank Slate', blurb: "A big screen on the dome, the crosshair is play, and speaker pods at the cheeks.", art: url('music-head-blank-slate'), width: 406, height: 540,
    display: { x: 126, y: 54, w: 155, h: 67, style: 'row', radius: 12 },
    visualizer: { x: 129, y: 128, w: 149, h: 34, style: 'bars' },
    hotspots: [{ control: 'play', x: 200, y: 246, r: 32 }, { control: 'prev', x: 94, y: 236, r: 12 }, { control: 'next', x: 312, y: 236, r: 12 }, { control: 'shuffle', x: 43, y: 362, r: 10 }, { control: 'repeat', x: 363, y: 362, r: 10 }, { control: 'minimize', x: 192, y: 32, r: 10 }, { control: 'close', x: 214, y: 32, r: 10 }],
    accent: '#ff3b5c',
  },
  // Bubblegum Bloodbath pack (2026-11-28): cut from Cyber's approved skin-pack board.
  {
    id: 'bbb-dead-doll-exe', name: 'Dead Doll.exe', blurb: "Cyber’s head with a pink screen visor, chrome speakers and dangling cross and heart charms.", art: url('music-bbb-dead-doll-exe'), width: 487, height: 462,
    display: { x: 148, y: 133, w: 204, h: 57, style: 'row', radius: 5 },
    visualizer: { x: 150, y: 193, w: 200, h: 21, style: 'bars' },
    hotspots: [{ control: 'prev', x: 173, y: 245, r: 16 }, { control: 'play', x: 223, y: 245, r: 18 }, { control: 'next', x: 269, y: 245, r: 16 }, { control: 'shuffle', x: 315, y: 245, r: 15 }, { control: 'minimize', x: 296, y: 113, r: 9 }, { control: 'close', x: 343, y: 113, r: 9 }],
    accent: '#ff5fa8',
  },
  {
    id: 'bbb-bubblegum-butcher', name: 'Bubblegum Butcher', blurb: "A glossy bubblegum bubble dripping pink, with a razor blade and a cherry.", art: url('music-bbb-bubblegum-butcher'), width: 444, height: 448,
    display: { x: 107, y: 131, w: 234, h: 61, style: 'row', radius: 13 },
    visualizer: { x: 109, y: 195, w: 230, h: 35, style: 'bars' },
    hotspots: [{ control: 'prev', x: 120, y: 287, r: 20 }, { control: 'play', x: 174, y: 287, r: 24 }, { control: 'next', x: 229, y: 287, r: 20 }, { control: 'shuffle', x: 279, y: 287, r: 18 }, { control: 'repeat', x: 327, y: 287, r: 18 }],
    volume: { x: 120, y: 334, w: 190 },
    accent: '#ff7ac4',
  },
  {
    id: 'bbb-bloodbath-bootleg', name: 'Bloodbath Bootleg', blurb: "A battered bootleg deck with a chained heart, a skull charm and a BBBB sticker.", art: url('music-bbb-bloodbath-bootleg'), width: 499, height: 344,
    display: { x: 128, y: 94, w: 299, h: 54, style: 'row', radius: 5 },
    visualizer: { x: 130, y: 151, w: 295, h: 38, style: 'bars' },
    hotspots: [{ control: 'prev', x: 172, y: 228, r: 20 }, { control: 'play', x: 242, y: 228, r: 22 }, { control: 'next', x: 312, y: 228, r: 20 }, { control: 'stop', x: 382, y: 228, r: 20 }, { control: 'minimize', x: 375, y: 59, r: 9 }, { control: 'close', x: 422, y: 59, r: 9 }],
    accent: '#e05bd8',
  },
  {
    id: 'bbb-lipgloss-overkill', name: 'Lipgloss Overkill', blurb: "A cracked makeup compact with glitter pans, heart buttons and a lipgloss wand.", art: url('music-bbb-lipgloss-overkill'), width: 444, height: 399,
    display: { x: 109, y: 169, w: 233, h: 54, style: 'row', radius: 7 },
    visualizer: { x: 111, y: 226, w: 229, h: 25, style: 'wave' },
    hotspots: [{ control: 'prev', x: 136, y: 291, r: 22 }, { control: 'play', x: 225, y: 291, r: 28 }, { control: 'next', x: 313, y: 291, r: 22 }],
    accent: '#ff6fb2',
  },
  {
    id: 'bbb-freak-frequency', name: 'Freak Frequency', blurb: "A spiked chrome boombox with fishnet speakers, a spinning disc and a Rated F sticker.", art: url('music-bbb-freak-frequency'), width: 527, height: 338,
    display: { x: 273, y: 74, w: 219, h: 60, style: 'row', radius: 7 },
    visualizer: { x: 275, y: 137, w: 215, h: 32, style: 'bars' },
    hotspots: [{ control: 'prev', x: 304, y: 205, r: 18 }, { control: 'play', x: 379, y: 205, r: 22 }, { control: 'next', x: 454, y: 205, r: 18 }],
    spin: { x: 147, y: 145, rx: 96, ry: 96 },
    accent: '#ff4fd8',
  },
  // Candy pack, Vol. 01 (2026-11-28): cut from Cyber's approved pink skin-pack board.
  {
    id: 'candy-lollipop-fm', name: 'Lollipop FM', blurb: "A swirly lollipop radio with a bow, a star and a skull charm on a chain.", art: url('music-candy-lollipop-fm'), width: 391, height: 533,
    display: { x: 108, y: 117, w: 207, h: 63, style: 'row', radius: 9 },
    visualizer: { x: 112, y: 183, w: 199, h: 36, style: 'bars' },
    hotspots: [{ control: 'prev', x: 137, y: 265, r: 22 }, { control: 'play', x: 214, y: 265, r: 30 }, { control: 'next', x: 286, y: 265, r: 22 }, { control: 'minimize', x: 241, y: 48, r: 10 }, { control: 'close', x: 298, y: 48, r: 10 }],
    accent: '#ff5fa8',
  },
  {
    id: 'candy-sugarsaw', name: 'Sugarsaw', blurb: "A hot-pink chainsaw with heart cut-outs in the blade, which doubles as the volume.", art: url('music-candy-sugarsaw'), width: 922, height: 292,
    display: { x: 249, y: 120, w: 220, h: 54, style: 'row', radius: 7 },
    visualizer: { x: 251, y: 177, w: 216, h: 33, style: 'bars' },
    hotspots: [{ control: 'prev', x: 286, y: 240, r: 20 }, { control: 'play', x: 351, y: 240, r: 28 }, { control: 'next', x: 414, y: 240, r: 20 }, { control: 'minimize', x: 407, y: 100, r: 9 }, { control: 'close', x: 446, y: 100, r: 9 }],
    volume: { x: 539, y: 203, w: 280 },
    accent: '#ff4f9e',
  },
  {
    id: 'candy-heart-attack', name: 'Heart Attack', blurb: "A jeweled heart with winged skulls and a cracked screen.", art: url('music-candy-heart-attack'), width: 558, height: 440,
    display: { x: 136, y: 147, w: 302, h: 62, style: 'row', radius: 9 },
    visualizer: { x: 138, y: 212, w: 298, h: 37, style: 'bars' },
    hotspots: [{ control: 'prev', x: 218, y: 294, r: 24 }, { control: 'play', x: 284, y: 294, r: 30 }, { control: 'next', x: 361, y: 294, r: 24 }, { control: 'minimize', x: 378, y: 79, r: 10 }, { control: 'close', x: 429, y: 79, r: 10 }],
    accent: '#ff3f8e',
  },
  {
    id: 'candy-rainbow-rampage', name: 'Rainbow Rampage', blurb: "A glittery rainbow on clouds with jelly stars.", art: url('music-candy-rainbow-rampage'), width: 556, height: 348,
    display: { x: 184, y: 161, w: 228, h: 56, style: 'row', radius: 7 },
    visualizer: { x: 186, y: 220, w: 224, h: 28, style: 'bars' },
    hotspots: [{ control: 'prev', x: 216, y: 292, r: 20 }, { control: 'play', x: 284, y: 292, r: 28 }, { control: 'next', x: 351, y: 292, r: 20 }, { control: 'minimize', x: 343, y: 80, r: 10 }, { control: 'close', x: 398, y: 80, r: 10 }],
    accent: '#c77dff',
  },
  {
    id: 'candy-varsity-vixen', name: 'Varsity Vixen', blurb: "A varsity shield with pom-poms, a letter V and stripes.", art: url('music-candy-varsity-vixen'), width: 570, height: 403,
    display: { x: 158, y: 127, w: 274, h: 62, style: 'row', radius: 9 },
    visualizer: { x: 160, y: 192, w: 270, h: 29, style: 'bars' },
    hotspots: [{ control: 'prev', x: 232, y: 243, r: 15 }, { control: 'play', x: 295, y: 243, r: 18 }, { control: 'next', x: 358, y: 243, r: 15 }],
    accent: '#ff5fa8',
  },
]

export const CLASSIC = 'classic'
export const findMusicSkin = (id: string) => MUSIC_SKINS.find(skin => skin.id === id)
