/// <reference types="vitest/config" />
import { getViteConfig } from 'astro/config'

// Astro's Vite config lets tests import `.astro` components.
export default getViteConfig({
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['test/**/*.test.ts'],
          exclude: ['test/**/*.image.test.ts'],
        },
      },
      {
        // Runs the image built by `nx image public-website`, with Podman.
        extends: true,
        test: {
          name: 'image',
          include: ['test/**/*.image.test.ts'],
          hookTimeout: 60_000,
        },
      },
    ],
  },
})
