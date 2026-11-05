import { createMemoryHistory } from '@tanstack/react-router'
import { render } from 'vitest-browser-react'
import { App } from '../../src/app.tsx'
import { createAppRouter } from '../../src/router.ts'

/**
 * Renders the web client at a route, with every provider that users get, and
 * resolves once the route's page has loaded.
 */
export async function renderRoute(path: string) {
  const router = createAppRouter(
    createMemoryHistory({ initialEntries: [path] }),
  )
  await router.load()

  return { router, screen: await render(<App router={router} />) }
}
