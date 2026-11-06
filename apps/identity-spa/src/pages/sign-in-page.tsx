import { useIntl } from 'react-intl'

/**
 * The placeholder sign-in page, which the identity host serves where it sends a
 * signed-out visitor. The "Continue with email" form replaces it in the story that
 * proves an email with a link or a code (see docs/upcoming-stories.md).
 */
export function SignInPage() {
  const intl = useIntl()

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-medium">
        {intl.formatMessage({
          id: 'signIn.heading',
          defaultMessage: 'Sign in to B2C Starter',
        })}
      </h1>
      <p>
        {intl.formatMessage({
          id: 'signIn.comingSoon',
          defaultMessage: 'Signing in with your email is coming soon.',
        })}
      </p>
    </main>
  )
}
