import type { StorybookConfig } from '@storybook/react-vite'
import tailwindcss from '@tailwindcss/vite'

export default {
  addons: ['@storybook/addon-a11y', '@storybook/addon-vitest'],
  core: { disableTelemetry: true },
  framework: '@storybook/react-vite',
  stories: ['../src/**/*.stories.tsx'],
  // As the GUIs do, so that a story follows the OS's colour scheme.
  staticDirs: ['../public'],
  previewHead: (head = '') => `${head}<script src="/color-scheme.js"></script>`,
  viteFinal: (config) => ({
    ...config,
    plugins: [...(config.plugins ?? []), tailwindcss()],
  }),
} satisfies StorybookConfig
