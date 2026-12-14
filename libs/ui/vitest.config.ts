import { fileURLToPath } from 'node:url'
import {
  browser,
  componentProject,
  unitProject,
} from '@bryandrenner/browser-testing/vitest-projects'
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'

const STORYBOOK_CONFIG = fileURLToPath(new URL('.storybook', import.meta.url))

// A desktop's, rather than a phone's, so that the stories show what most users of a GUI
// see, such as the app shell's sidebar, rather than its sheet.
const VIEWPORT = { width: 1280, height: 800 }

export default defineConfig({
  plugins: [tailwindcss()],
  test: {
    projects: [
      // Each story, as a test, for the `story-test` target.
      {
        extends: true,
        plugins: [storybookTest({ configDir: STORYBOOK_CONFIG })],
        test: {
          name: 'storybook',
          browser: browser({ viewport: VIEWPORT }),
        },
      },
      // The same stories in the dark scheme, so that their contrast is checked there too.
      {
        extends: true,
        plugins: [storybookTest({ configDir: STORYBOOK_CONFIG })],
        test: {
          name: 'storybook-dark',
          browser: browser({ colorScheme: 'dark', viewport: VIEWPORT }),
        },
      },
      unitProject,
      componentProject({
        viewport: VIEWPORT,
        // What `storybookTest` sets, to say that Vitest, rather than Storybook's own
        // test runner, is what a failed accessibility check should fail.
        env: { VITEST_STORYBOOK: 'false' },
      }),
    ],
  },
})
