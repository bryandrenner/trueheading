import type { Config } from 'prettier'

export default {
  semi: false,
  singleQuote: true,
  plugins: ['prettier-plugin-astro'],
  overrides: [
    {
      // With `never`, a table wider than `printWidth` prints compactly, so
      // editing one cell changes one line rather than re-padding every row. A
      // narrow table stays aligned. Prose is one paragraph per line either way.
      files: '*.md',
      options: { proseWrap: 'never' },
    },
  ],
} satisfies Config
