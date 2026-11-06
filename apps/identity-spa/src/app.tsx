import { RouterProvider } from '@tanstack/react-router'
import { IntlProvider } from 'react-intl'
import type { AppRouter } from './router.ts'

// English alone, with each message's `defaultMessage`, until the localization epic.
const LOCALE = 'en'

/** Every provider a page needs, so that a component test renders what visitors get. */
export function App({ router }: { router: AppRouter }) {
  return (
    <IntlProvider locale={LOCALE} defaultLocale={LOCALE}>
      <RouterProvider router={router} />
    </IntlProvider>
  )
}
