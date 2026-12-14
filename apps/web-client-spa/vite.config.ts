import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { PRODUCT_NAME } from './src/product.ts'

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
    productName(),
  ],
  build: {
    // So that the BFF's Content Security Policy needn't allow `data:` images and fonts.
    assetsInlineLimit: 0,
  },
})

// Puts the product's name in `index.html`, such as in its title, from the one place
// that the web client's code takes it from too.
function productName(): Plugin {
  return {
    name: 'product-name',
    transformIndexHtml: (html) =>
      html.replaceAll('%PRODUCT_NAME%', PRODUCT_NAME),
  }
}
