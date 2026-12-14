import { Page, PageHeading } from '@bryandrenner/ui/components/page'
import { useIntl } from 'react-intl'

/**
 * Where a browser lands once signed in, when no client, such as the web client, asked
 * for the sign-in.
 */
export function SignedInPage() {
  const intl = useIntl()

  return (
    <Page>
      <PageHeading>
        {intl.formatMessage({
          id: 'signedIn.heading',
          defaultMessage: 'You’re signed in',
        })}
      </PageHeading>
      <p>
        {intl.formatMessage({
          id: 'signedIn.closePage',
          defaultMessage: 'You can close this page.',
        })}
      </p>
    </Page>
  )
}
