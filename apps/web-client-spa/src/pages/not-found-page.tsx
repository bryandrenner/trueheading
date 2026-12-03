import { useIntl } from 'react-intl'
import { RouterLinkButton } from '../router-links.ts'

/** What the SPA shows for a route it doesn't have. */
export function NotFoundPage() {
  const intl = useIntl()

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-medium">
        {intl.formatMessage({
          id: 'notFound.heading',
          defaultMessage: 'Page not found',
        })}
      </h1>
      <RouterLinkButton to="/">
        {intl.formatMessage({
          id: 'notFound.goHome',
          defaultMessage: 'Go to the home page',
        })}
      </RouterLinkButton>
    </main>
  )
}
