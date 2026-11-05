import { QueryClient } from '@tanstack/react-query'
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

  // With nothing cached between tests. Without retries, unlike what users get, so that
  // a test of a failure needn't wait out their backoff.
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return {
    router,
    screen: await render(<App queryClient={queryClient} router={router} />),
  }
}
