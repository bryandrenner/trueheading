import { AddIcon } from '@workspace/ui/components/icons'
import { Page } from '@workspace/ui/components/page'
import { useSuspenseQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { RouterLink, RouterLinkButton } from '../router-links.ts'
import { BusinessItemAtAddressContext } from './business-item-at-address.ts'
import { BackToBusinessItemsLink } from './business-item-back-links.tsx'
import { BusinessItemNotFoundHeading } from './business-item-details.tsx'
import { businessItemMessages } from './business-item-messages.ts'
import { businessItemQueries } from './business-item-queries.ts'

/**
 * The finished BusinessItem outside the trash with the canonical ID, ignoring case, for
 * the pages under its address. A draft, and an item in the trash, each have an address of
 * their own, by its ID.
 */
export function BusinessItemAtCanonicalId({
  canonicalId,
  children,
}: {
  canonicalId: string
  children: ReactNode
}) {
  const { data: item, refetch } = useSuspenseQuery(
    businessItemQueries.byCanonicalId(canonicalId),
  )

  return (
    <BusinessItemAtAddressContext
      value={{
        item,
        absent: <NotFound canonicalId={canonicalId} />,
        refetch,
      }}
    >
      {children}
    </BusinessItemAtAddressContext>
  )
}

function NotFound({ canonicalId }: { canonicalId: string }) {
  const intl = useIntl()
  return (
    <Page>
      <BackToBusinessItemsLink />
      <BusinessItemNotFoundHeading />
      <p>
        {intl.formatMessage(
          {
            id: 'businessItems.item.notFound',
            defaultMessage:
              'No finished business item of yours has the canonical ID {canonicalId}. Look among your <drafts>drafts</drafts>, or, if you deleted it, in the <trash>trash</trash>.',
          },
          {
            canonicalId,
            drafts: (chunks) => (
              <RouterLink to="/business-items/~/drafts">{chunks}</RouterLink>
            ),
            trash: (chunks) => (
              <RouterLink to="/business-items/~/trash">{chunks}</RouterLink>
            ),
          },
        )}
      </p>
      <RouterLinkButton to="/business-items/~/new">
        <AddIcon />
        {intl.formatMessage(businessItemMessages.add)}
      </RouterLinkButton>
    </Page>
  )
}
