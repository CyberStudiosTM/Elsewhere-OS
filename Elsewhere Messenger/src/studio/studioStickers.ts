// List bundled artwork by public path without importing or copying its pixels.
const paths = Object.keys(import.meta.glob([
  '/public/studio-stickers/**/*',
  '/public/studio-stationary/**/*',
  '/public/studio-backgrounds/**/*',
])).sort()
const imageExtension = /\.(png|webp|gif|jpe?g)$/i

export const studioArtwork = new Map(paths.filter(path => imageExtension.test(path)).map(path => {
  const [folder, ...parts] = path.slice('/public/'.length).split('/')
  const relative = parts.join('/')
  const id = folder === 'studio-stickers' ? relative : folder + ':' + relative
  const name = parts.at(-1)!.replace(imageExtension, '').replace(/[-_]/g, ' ')
  const pack = parts.slice(0, -1).join(' / ')
  const url = import.meta.env.BASE_URL + folder + '/' + parts.map(encodeURIComponent).join('/')
  return [id, { id, folder, pack, name, url }] as const
}))

export const studioStickers = new Map(
  [...studioArtwork].filter(([, art]) => art.folder === 'studio-stickers'),
)
export const studioBackgrounds = new Map(
  [...studioArtwork].filter(([, art]) => art.folder === 'studio-backgrounds'),
)
