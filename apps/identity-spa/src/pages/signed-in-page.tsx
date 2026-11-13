import { useIntl } from 'react-intl'

/**
 * Where a browser lands once signed in, when no client, such as the web client, asked
 * for the sign-in.
 */
export function SignedInPage() {
  const intl = useIntl()

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-medium">
        {intl.formatMessage({
          id: 'signedIn.heading',
          defaultMessage: 'You’re signed in',
        })}
      </h1>
      <p>
        {intl.formatMessage({
          id: 'signedIn.closePage',
          defaultMessage: 'You can close this page.',
        })}
      </p>
    </main>
  )
}
