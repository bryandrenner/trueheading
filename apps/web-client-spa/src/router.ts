import { createRouter, type RouterHistory } from '@tanstack/react-router'
import { PageLoading, RouteFailure } from './page-status.tsx'
import type { RouterContext } from './routes/__root.tsx'
import { routeTree } from './routeTree.gen.ts'

/**
 * The web client's router, from the files in `routes/`.
 *
 * @param history Where it reads the URL from. A component test passes one from
 * `createMemoryHistory`, to start at a route without changing the browser's URL.
 */
export function createAppRouter(
  context: RouterContext,
  history?: RouterHistory,
) {
  return createRouter({
    routeTree,
    context,
    defaultPendingComponent: PageLoading,
    defaultErrorComponent: RouteFailure,
    // At once, rather than after a second in which nothing seems to happen, and for no
    // longer than it takes. What's cached already loads without it.
    defaultPendingMs: 0,
    defaultPendingMinMs: 0,
    ...(history === undefined ? {} : { history }),
  })
}

export type AppRouter = ReturnType<typeof createAppRouter>

// So that TanStack Router's types, such as a link's `to`, know the web client's routes.
declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter
  }
}
