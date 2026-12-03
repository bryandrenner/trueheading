import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'astro/config'

// The Aspire AppHost assigns the dev server's port through `PORT`. Without
// it, such as under `nx start public-website`, Astro's default port applies.
const port = process.env['PORT']

export default defineConfig({
  // The skin's files that every GUI serves unbundled at its root, such as the
  // colour-scheme script, which must run before the first paint.
  publicDir: fileURLToPath(new URL('../../libs/ui/public', import.meta.url)),
  ...(port === undefined ? {} : { server: { port: Number(port) } }),
  vite: {
    plugins: [tailwindcss()],
  },
  build: {
    // By default, Astro inlines small stylesheets, which the image's Content
    // Security Policy (in `nginx/default.conf`) would block.
    inlineStylesheets: 'never',
  },
})
