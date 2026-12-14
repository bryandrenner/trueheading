import { Page, PageHeading } from '@bryandrenner/ui/components/page'
import { useIntl } from 'react-intl'
import { RouterLinkButton } from '../router-links.ts'

/** What the SPA shows for a route it doesn't have. */
export function NotFoundPage() {
  const intl = useIntl()

  return (
    <Page>
      <PageHeading>
        {intl.formatMessage({
          id: 'notFound.heading',
          defaultMessage: 'Page not found',
        })}
      </PageHeading>
      <RouterLinkButton to="/">
        {intl.formatMessage({
          id: 'notFound.goHome',
          defaultMessage: 'Go to the home page',
        })}
      </RouterLinkButton>
    </Page>
  )
}
