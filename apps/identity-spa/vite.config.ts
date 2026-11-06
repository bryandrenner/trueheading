import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
    // Before React's plugin, as its docs require, since it rewrites the route files.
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
