import { playwright } from '@vitest/browser-playwright'
import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      projects: [
        {
          extends: true,
          test: {
            name: 'unit',
            include: ['test/**/*.test.ts'],
          },
        },
        {
          // In a real browser, since color contrast and focus can't be checked
          // without one. So these are in `CI=true just verify`, not `just verify`.
          extends: true,
          test: {
            name: 'component',
            include: ['test/**/*.test.tsx'],
            setupFiles: ['test/setup.ts'],
            browser: {
              enabled: true,
              headless: true,
              instances: [{ browser: 'chromium' }],
              provider: playwright(),
              // Visual regression waits for the first real UI, so a failure's
              // output says enough for now.
              screenshotFailures: false,
            },
          },
        },
      ],
    },
  }),
)
