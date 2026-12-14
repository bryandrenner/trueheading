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
    // The `generate-routes` target also writes the route tree, and doesn't read this
    // file, so an option that changes the tree belongs in a tsr.config.json beside it,
    // which both read.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  server: {
    // When started alone, so that it doesn't take the web client SPA's port, which is
    // Vite's default. The identity host's launch profile forwards here. The AppHost
    // chooses a port of its own.
    port: 5174,
  },
  build: {
    // So that the identity host's Content Security Policy needn't allow `data:`
    // images and fonts.
    assetsInlineLimit: 0,
  },
})
