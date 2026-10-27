import { defineConfig } from 'astro/config'

// The Aspire AppHost assigns the dev server's port through `PORT`. Without
// it, such as under `nx dev public-website`, Astro's default port applies.
const port = process.env['PORT']

export default defineConfig({
  ...(port === undefined ? {} : { server: { port: Number(port) } }),
})
