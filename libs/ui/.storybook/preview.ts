import type { Preview } from '@storybook/react-vite'
import '../src/styles/globals.css'

export default {
  parameters: {
    // Fails a story's test on any accessibility violation, rather than only
    // reporting it in Storybook's panel.
    a11y: { test: 'error' },
  },
} satisfies Preview
