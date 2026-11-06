import { playwright } from '@vitest/browser-playwright'
import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

// Only component tests so far. A `unit` project, for `.test.ts` files that need no
// browser, joins as the web client SPA's has, with the first of them.
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      projects: [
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
              // Chromium writes each frame's console to stderr, which Playwright
              // shows only when DEBUG includes `pw:browser`, as `CI=true just
              // verify` sets.
              provider: playwright({
                launchOptions: { args: ['--enable-logging=stderr'] },
              }),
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
