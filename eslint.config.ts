import { fileURLToPath } from 'node:url'
import js from '@eslint/js'
import globals from 'globals'
import prettier from 'eslint-config-prettier/flat'
import tanstackQuery from '@tanstack/eslint-plugin-query'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores, includeIgnoreFile } from 'eslint/config'

const gitignorePath = fileURLToPath(new URL('.gitignore', import.meta.url))

export default defineConfig([
  includeIgnoreFile(gitignorePath, { gitignoreResolution: true }),
  // TanStack Router's plugin, and openapi-typescript, write these.
  globalIgnores([
    'apps/web-client-spa/src/routeTree.gen.ts',
    'libs/api-client/src/*.gen.ts',
  ]),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      ecmaVersion: 2025,
      globals: globals.node,
      parserOptions: { projectService: true },
    },
    linterOptions: {
      reportUnusedDisableDirectives: true,
      reportUnusedInlineConfigs: 'warn',
    },
    rules: {
      '@typescript-eslint/no-empty-object-type': [
        'warn',
        // Prefer interfaces over `type` aliases for complex shapes. `type`
        // aliases expand fully in errors and IntelliSense, obscuring the name,
        // whereas interface names are preserved. An interface with `extends`
        // and no additional properties can therefore act as a readable alias.
        //
        // See TypeScript issue: https://github.com/microsoft/TypeScript/issues/45954
        { allowInterfaces: 'always' },
      ],
      // Unused variables are a natural part of development and shouldn't fail
      // lint. Once code is pushed, though, they more likely indicate a
      // forgotten cleanup and should be flagged.
      '@typescript-eslint/no-unused-vars':
        process.env['CI'] === 'true' ? 'warn' : 'off',
    },
  },
  {
    files: ['**/*.tsx'],
    extends: [
      jsxA11y.flatConfigs.strict,
      reactHooks.configs.flat.recommended,
      tanstackQuery.configs['flat/recommended'],
    ],
    languageOptions: { globals: globals.browser },
  },
  prettier,
])
