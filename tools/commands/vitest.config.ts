import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts'],
        },
      },
      {
        // These police the whole repository, rather than a script, so their Nx
        // target, `check-config`, runs again after any change.
        test: {
          name: 'config',
          include: ['config-tests/**/*.test.ts'],
        },
      },
    ],
  },
})
