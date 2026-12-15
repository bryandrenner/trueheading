import { Page } from '@workspace/ui/components/page'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Navigate } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { businessItemAddress } from './business-item-address.ts'
import { BusinessItemAtAddressContext } from './business-item-at-address.ts'
import { BackToDraftsLink } from './business-item-back-links.tsx'
import { BusinessItemNotFoundHeading } from './business-item-details.tsx'
import { businessItemMessages } from './business-item-messages.ts'
import { businessItemQueries } from './business-item-queries.ts'

/**
 * The draft outside the trash with the ID, since a finished item may have its canonical
 * ID, for the pages under its address. Once it's finished, or in the trash, however that
 * happened, its pages go to the item's own address.
 */
export function DraftBusinessItemAtId({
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
        item: item?.draft === true && item.deletedAt === null ? item : null,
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
      <BackToDraftsLink />
      <BusinessItemNotFoundHeading />
      <p>{intl.formatMessage(businessItemMessages.notFoundById)}</p>
    </Page>
  )
}
