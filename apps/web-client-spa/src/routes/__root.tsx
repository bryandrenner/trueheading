import type { QueryClient } from '@tanstack/react-query'
import { createRootRouteWithContext, Outlet } from '@tanstack/react-router'

/** What every route's `beforeLoad` and `loader` can use. */
export interface RouterContext {
  /** Where a loader puts what its page reads, with `useSuspenseQuery`. */
  queryClient: QueryClient
  /**
   * Leaves the SPA for a URL that the BFF serves, such as where it signs the browser in
   * or out, which the router can't reach. A component test gives a stand-in, so that its
   * page stays.
   */
  leavePage: (url: string) => void
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
})
