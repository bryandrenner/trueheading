import { playwright } from '@vitest/browser-playwright'
import type { TestProjectInlineConfiguration } from 'vitest/config'
import type { BrowserConfigOptions } from 'vitest/node'

export interface BrowserOptions {
  /** The OS's preference, which `ui`'s `color-scheme.js` follows. Light by default. */
  colorScheme?: 'light' | 'dark'
  /** A phone's, as Vitest's is, by default. */
  viewport?: { width: number; height: number }
}

/** The `.test.ts` files in a project's `test/` folder, in Node, for its `test` target. */
export const unitProject = {
  extends: true,
  test: {
    name: 'unit',
    include: ['test/**/*.test.ts'],
  },
} satisfies TestProjectInlineConfiguration

/**
 * The `.test.tsx` files in a project's `test/` folder, for its `component-test` target. In
 * a real browser, since color contrast and focus can't be checked without one. So these
 * are in `CI=true mise verify`, not `mise verify`.
 */
export function componentProject({
  env = {},
  ...options
}: BrowserOptions & { env?: Record<string, string> } = {}) {
  return {
    extends: true,
    // vitest-browser-react, which renders each test's components, isn't pre-bundled, so
    // without this, Vite finds react-dom/client only once a test renders, then reloads
    // that test with a second copy of React, whose hooks then fail.
    optimizeDeps: { include: ['react-dom/client'] },
    test: {
      name: 'component',
      include: ['test/**/*.test.tsx'],
      setupFiles: ['test/setup.ts'],
      env,
      browser: browser(options),
    },
  } satisfies TestProjectInlineConfiguration
}

/**
 * The browser that a Vitest project runs its tests in. A new object for each project,
 * since Vitest names the instances it's given.
 */
export function browser({
  colorScheme = 'light',
  viewport,
}: BrowserOptions = {}) {
  return {
    enabled: true,
    headless: true,
    instances: [{ browser: 'chromium' }],
    // Chromium writes each frame's console to stderr, which Playwright shows only when
    // DEBUG includes `pw:browser`, as `CI=true mise verify` sets.
    provider: playwright({
      launchOptions: { args: ['--enable-logging=stderr'] },
      contextOptions: { colorScheme },
    }),
    // Visual regression waits for the first real UI, so a failure's output says enough
    // for now.
    screenshotFailures: false,
    ...(viewport === undefined ? {} : { viewport }),
  } satisfies BrowserConfigOptions
}
