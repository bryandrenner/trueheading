import { createRouter, type RouterHistory } from '@tanstack/react-router'
import { NotFoundPage } from './pages/not-found-page.tsx'
import { routeTree } from './routeTree.gen.ts'

/**
 * The identity host's router, from the files in `routes/`.
 *
 * @param history Where it reads the URL from. A component test passes one from
 * `createMemoryHistory`, to start at a route without changing the browser's URL.
 */
export function createAppRouter(history?: RouterHistory) {
  return createRouter({
    routeTree,
    defaultNotFoundComponent: NotFoundPage,
    ...(history === undefined ? {} : { history }),
  })
}

export type AppRouter = ReturnType<typeof createAppRouter>

// So that TanStack Router's types, such as a link's `to`, know the identity host's routes.
declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter
  }
}
