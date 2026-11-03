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
          exclude: ['test/**/*.image.test.ts', 'test/**/*.smoke.test.ts'],
        },
      },
      {
        // Runs the image built by `nx package public-website`, with Podman.
        extends: true,
        test: {
          name: 'image',
          include: ['test/**/*.image.test.ts'],
          hookTimeout: 60_000,
        },
      },
      {
        // Requests the deployed homepage, at `DEPLOYED_URL`, after each rollout.
        extends: true,
        test: {
          name: 'smoke',
          include: ['test/**/*.smoke.test.ts'],
        },
      },
    ],
  },
})
