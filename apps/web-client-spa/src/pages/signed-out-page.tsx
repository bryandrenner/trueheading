import { Button } from '@bryandrenner/ui/components/button'
import { useIntl } from 'react-intl'
import { useLeavePage } from '../leave-page.ts'
import { signInUrl } from '../user-query.ts'

/**
 * Where the browser lands once signed out, or when signing in failed, with a way to sign
 * in again.
 */
export function SignedOutPage({ signInFailed }: { signInFailed: boolean }) {
  const intl = useIntl()
  const leavePage = useLeavePage()

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-medium">
        {signInFailed
          ? intl.formatMessage({
              id: 'signedOut.signInFailedHeading',
              defaultMessage: 'We couldn’t sign you in',
            })
          : intl.formatMessage({
              id: 'signedOut.heading',
              defaultMessage: 'You’re signed out',
            })}
      </h1>
      {signInFailed ? (
        <p>
          {intl.formatMessage({
            id: 'signedOut.signInFailed',
            defaultMessage: 'Please try again.',
          })}
        </p>
      ) : null}
      <Button
        onPress={() => {
          leavePage(signInUrl('/'))
        }}
      >
        {intl.formatMessage({
          id: 'signedOut.signIn',
          defaultMessage: 'Sign in',
        })}
      </Button>
    </main>
  )
}
