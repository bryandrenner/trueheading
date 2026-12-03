import { fileURLToPath } from 'node:url'
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin'
import tailwindcss from '@tailwindcss/vite'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

const STORYBOOK_CONFIG = fileURLToPath(new URL('.storybook', import.meta.url))

// A new object for each project, since Vitest names the instances it's given.
const browser = (colorScheme: 'light' | 'dark' = 'light') => ({
  enabled: true,
  headless: true,
  instances: [{ browser: 'chromium' as const }],
  // Chromium writes each frame's console to stderr, which Playwright shows only
  // when DEBUG includes `pw:browser`, as `CI=true mise verify` sets.
  provider: playwright({
    launchOptions: { args: ['--enable-logging=stderr'] },
    // The OS's preference, which `public/color-scheme.js` follows.
    contextOptions: { colorScheme },
  }),
  // Visual regression waits for the first real UI, so a failure's output says
  // enough for now.
  screenshotFailures: false,
  // A desktop's, rather than Vitest's default phone's, so that the stories show what
  // most users of a GUI see, such as the app shell's sidebar, rather than its sheet.
  viewport: { width: 1280, height: 800 },
})

// Runs each story as a test, in a real browser, since color contrast and focus can't
// be checked without one. So these are in `CI=true mise verify`, not `mise verify`.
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
      // The same stories in the dark scheme, so that their contrast is checked there too.
      {
        extends: true,
        plugins: [storybookTest({ configDir: STORYBOOK_CONFIG })],
        test: {
          name: 'storybook-dark',
          browser: browser('dark'),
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
