// Declares Astro's globals before `astro sync` has generated
// `.astro/types.d.ts`, so a fresh clone lints and typechecks.
/// <reference types="astro/client" />

// Only Astro's own tooling, such as `astro check`, resolves `.astro` imports.
// This gives plain TypeScript, and so ESLint, a type for them, as in tests.
declare module '*.astro' {
  import type { AstroComponentFactory } from 'astro/runtime/server/index.js'
  const component: AstroComponentFactory
  export default component
}
