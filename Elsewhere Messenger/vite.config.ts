/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { treasurePreview } from './scripts/treasure-preview.mjs'

// Code points at public files with root paths ('/approved/...'). When the web build is served from a
// sub-folder (GitHub Pages before the custom domain), prefix those paths with the base.
function publicPathsUnderBase(): Plugin {
  let base = '/'
  return {
    name: 'public-paths-under-base', enforce: 'pre',
    configResolved(config) { base = config.base },
    transform(code, id) {
      if (base === '/' || !/\.(tsx?|css)$/.test(id) || id.includes('node_modules')) return null
      const next = code.replace(/(['"`(])\/(approved|media-skins|studio-skins|studio-stickers|web-treasures|web)\//g, `$1${base}$2/`)
      return next === code ? null : { code: next, map: null }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), treasurePreview(), publicPathsUnderBase()],
  // Tests read the Studio stylesheet to check every skin token has a Classic default.
  test: { css: { include: [/Studio\.css/] } },
})
