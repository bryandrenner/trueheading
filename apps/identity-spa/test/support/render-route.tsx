import { createMemoryHistory } from '@tanstack/react-router'
import { vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { App } from '../../src/app.tsx'
import { LeavePageContext } from '../../src/leave-page.ts'
import { createAppRouter } from '../../src/router.ts'

/**
 * Renders the identity host's SPA at a route, with every provider that visitors get,
 * and resolves once the route's page has loaded.
 *
 * @returns With `leavePage`, which stands in for leaving the SPA, such as for a
 * client's authorization request, so that the test's page stays.
 */
export async function renderRoute(path: string) {
  const router = createAppRouter(
    createMemoryHistory({ initialEntries: [path] }),
  )
  await router.load()
  const leavePage = vi.fn<(url: string) => void>()

  return {
    router,
    leavePage,
    screen: await render(
      <LeavePageContext value={leavePage}>
        <App router={router} />
      </LeavePageContext>,
    ),
  }
}
