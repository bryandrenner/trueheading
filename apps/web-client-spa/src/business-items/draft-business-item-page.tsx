import { Page } from '@workspace/ui/components/page'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Navigate } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import { businessItemAddress } from './business-item-address.ts'
import { BackToDraftsLink } from './business-item-back-links.tsx'
import { BusinessItemNotFoundHeading } from './business-item-details.tsx'
import { businessItemMessages } from './business-item-messages.ts'
import { businessItemQueries } from './business-item-queries.ts'
import { EditableBusinessItem } from './editable-business-item.tsx'

/**
 * A draft outside the trash, found by its ID, since a finished item may have its
 * canonical ID, which the user edits, as `EditableBusinessItem` says. Once it's finished,
 * or in the trash, however that happened, the page goes to the item's own.
 */
export function DraftBusinessItemPage({ id }: { id: string }) {
  const { data: item, refetch } = useSuspenseQuery(businessItemQueries.byId(id))

  return (
    <EditableBusinessItem
      item={item?.draft === true && item.deletedAt === null ? item : null}
      absent={
        item === null ? (
          <NotFound />
        ) : (
          <Navigate {...businessItemAddress(item)} replace />
        )
      }
      refetch={refetch}
    />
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
