import { Page } from '@workspace/ui/components/page'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Navigate } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { businessItemAddress } from './business-item-address.ts'
import { BusinessItemAtAddressContext } from './business-item-at-address.ts'
import { BackToTrashLink } from './business-item-back-links.tsx'
import { BusinessItemNotFoundHeading } from './business-item-details.tsx'
import { businessItemMessages } from './business-item-messages.ts'
import { businessItemQueries } from './business-item-queries.ts'

/**
 * The BusinessItem in the trash with the ID, since an item outside the trash may have its
 * canonical ID, for the pages under its address. Once it's out of the trash, however that
 * happened, its pages go to the item's own address, at its canonical ID, or among the
 * drafts, for a draft.
 */
export function TrashedBusinessItemAtId({
  id,
  children,
}: {
  id: string
  children: ReactNode
}) {
  const { data: item, refetch } = useSuspenseQuery(businessItemQueries.byId(id))

  return (
    <BusinessItemAtAddressContext
      value={{
        item: item !== null && item.deletedAt !== null ? item : null,
        absent:
          item === null ? (
            <NotFound />
          ) : (
            <Navigate {...businessItemAddress(item)} replace />
          ),
        refetch,
      }}
    >
      {children}
    </BusinessItemAtAddressContext>
  )
}

function NotFound() {
  const intl = useIntl()
  return (
    <Page>
      <BackToTrashLink />
      <BusinessItemNotFoundHeading />
      <p>{intl.formatMessage(businessItemMessages.notFoundById)}</p>
    </Page>
  )
}
