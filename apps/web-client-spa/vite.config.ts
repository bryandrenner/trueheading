import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig({
  // The skin's files that every GUI serves unbundled at its root, such as the
  // colour-scheme script, which must run before the first paint.
  publicDir: fileURLToPath(new URL('../../libs/ui/public', import.meta.url)),
  plugins: [
    // Before React's plugin, as its docs require, since it rewrites the route files.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  build: {
    // So that the BFF's Content Security Policy needn't allow `data:` images and fonts.
    assetsInlineLimit: 0,
  },
})
