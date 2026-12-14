import { Button } from '@bryandrenner/ui/components/button'
import { Page, PageHeading } from '@bryandrenner/ui/components/page'
import { useIntl } from 'react-intl'
import { signInUrl } from '../account/user-query.ts'
import { useLeavePage } from '../leave-page.ts'

/**
 * Where the browser lands once signed out, or when signing in failed, with a way to sign
 * in again.
 */
export function SignedOutPage({ signInFailed }: { signInFailed: boolean }) {
  const intl = useIntl()
  const leavePage = useLeavePage()

  return (
    <Page>
      <PageHeading>
        {signInFailed
          ? intl.formatMessage({
              id: 'signedOut.signInFailedHeading',
              defaultMessage: 'We couldn’t sign you in',
            })
          : intl.formatMessage({
              id: 'signedOut.heading',
              defaultMessage: 'You’re signed out',
            })}
      </PageHeading>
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
    </Page>
  )
}
