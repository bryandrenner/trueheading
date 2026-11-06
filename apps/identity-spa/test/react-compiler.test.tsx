import { expect, it } from 'vitest'
import { SignInPage } from '../src/pages/sign-in-page.tsx'

// So that nothing can turn off React Compiler without failing here. Without it,
// every page would still work, only re-rendering more than it should. It's here,
// rather than among unit tests, since the compiler leaves server-side code alone.
it('compiles the pages with React Compiler', () => {
  // What the compiler starts a component with: a cache of what it renders.
  expect(SignInPage.toString()).toMatch(/\b_c\d*\(\d+\)/)
})
