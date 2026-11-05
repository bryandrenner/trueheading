import { fileURLToPath } from 'node:url'
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin'
import tailwindcss from '@tailwindcss/vite'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

const STORYBOOK_CONFIG = fileURLToPath(new URL('.storybook', import.meta.url))

// A new object for each project, since Vitest names the instances it's given.
const browser = () => ({
  enabled: true,
  headless: true,
  instances: [{ browser: 'chromium' as const }],
  // Chromium writes each frame's console to stderr, which Playwright shows only
  // when DEBUG includes `pw:browser`, as `CI=true just verify` sets.
  provider: playwright({
    launchOptions: { args: ['--enable-logging=stderr'] },
  }),
  // Visual regression waits for the first real UI, so a failure's output says
  // enough for now.
  screenshotFailures: false,
})

// Runs each story as a test, in a real browser, since color contrast and focus can't
// be checked without one. So these are in `CI=true just verify`, not `just verify`.
export default defineConfig({
  plugins: [tailwindcss()],
  test: {
    projects: [
      {
        extends: true,
        plugins: [storybookTest({ configDir: STORYBOOK_CONFIG })],
        test: {
          name: 'storybook',
          browser: browser(),
        },
      },
      {
        extends: true,
        test: {
          name: 'component',
          include: ['test/**/*.test.tsx'],
          setupFiles: ['test/setup.ts'],
          // What `storybookTest` sets, to say that Vitest, rather than Storybook's
          // own test runner, is what a failed accessibility check should fail.
          env: { VITEST_STORYBOOK: 'false' },
          browser: browser(),
        },
      },
    ],
  },
})
