import { QueryClient } from '@tanstack/react-query'
import { createMemoryHistory } from '@tanstack/react-router'
import { vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { App } from '../../src/app.tsx'
import { LeavePageContext } from '../../src/leave-page.ts'
import { createAppRouter } from '../../src/router.ts'

/**
 * Renders the web client at a route, with every provider that users get, and
 * resolves once the route's page has loaded.
 *
 * @returns With `leavePage`, which stands in for leaving the SPA, such as to sign in
 * or out at the BFF, so that the test's page stays.
 */
export async function renderRoute(path: string) {
  const router = createAppRouter(
    createMemoryHistory({ initialEntries: [path] }),
  )
  await router.load()
  const leavePage = vi.fn<(url: string) => void>()

  // With nothing cached between tests. Without retries, unlike what users get, so that
  // a test of a failure needn't wait out their backoff.
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return {
    queryClient,
    router,
    leavePage,
    screen: await render(
      <LeavePageContext value={leavePage}>
        <App queryClient={queryClient} router={router} />
      </LeavePageContext>,
    ),
  }
}
