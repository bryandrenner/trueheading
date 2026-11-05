import { type QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { IntlProvider } from 'react-intl'
import type { AppRouter } from './router.ts'

// English alone, with each message's `defaultMessage`, until the localization epic.
const LOCALE = 'en'

/** Every provider a page needs, so that a component test renders what users get. */
export function App({
  queryClient,
  router,
}: {
  queryClient: QueryClient
  router: AppRouter
}) {
  return (
    <IntlProvider locale={LOCALE} defaultLocale={LOCALE}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </IntlProvider>
  )
}
