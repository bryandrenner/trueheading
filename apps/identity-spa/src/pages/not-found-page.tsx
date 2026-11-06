import { LinkButton } from '@bryandrenner/ui/components/button'
import { createLink } from '@tanstack/react-router'
import { useIntl } from 'react-intl'

// So that following it stays in the SPA, and its `to` is checked against the routes.
const RouterLinkButton = createLink(LinkButton)

/**
 * What the SPA shows for a route it doesn't have. The identity host has no home page,
 * so it points to signing in.
 */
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
      <RouterLinkButton to="/sign-in">
        {intl.formatMessage({
          id: 'notFound.goToSignIn',
          defaultMessage: 'Go to sign in',
        })}
      </RouterLinkButton>
    </main>
  )
}
