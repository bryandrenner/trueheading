import { createMemoryHistory } from '@tanstack/react-router'
import { vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { App } from '../../src/app.tsx'
import { createQueryClient } from '../../src/query-client.ts'
import { createAppRouter } from '../../src/router.ts'

/**
 * Renders the web client at a route, with every provider that users get.
 *
 * @returns With `leavePage`, which stands in for leaving the SPA, such as to sign in
 * or out at the BFF, so that the test's page stays.
 */
export async function renderRoute(path: string) {
  const leavePage = vi.fn<(url: string) => void>()
  // With nothing cached between tests. Without retries, unlike what users get, so that
  // a test of a failure needn't wait out their backoff.
  const queryClient = createQueryClient({ retry: false })
  const router = createAppRouter(
    { queryClient, leavePage },
    createMemoryHistory({ initialEntries: [path] }),
  )

  return {
    queryClient,
    router,
    leavePage,
    screen: await render(<App queryClient={queryClient} router={router} />),
  }
}
