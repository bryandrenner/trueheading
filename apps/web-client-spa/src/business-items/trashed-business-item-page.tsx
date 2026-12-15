import { Button } from '@workspace/ui/components/button'
import { RestoreIcon } from '@workspace/ui/components/icons'
import { Page } from '@workspace/ui/components/page'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Navigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { useToasts } from '../shell/toasts.ts'
import type { BusinessItem } from './business-item.ts'
import { businessItemAddress } from './business-item-address.ts'
import { businessItemLabel } from './business-item-label.ts'
import { BackToTrashLink } from './business-item-back-links.tsx'
import {
  BusinessItemFields,
  BusinessItemHeading,
  BusinessItemNotFoundHeading,
} from './business-item-details.tsx'
import {
  businessItemMessages,
  businessItemRestoredMessages,
} from './business-item-messages.ts'
import { useRestoreBusinessItem } from './business-item-mutations.ts'
import { businessItemProblemMessage } from './business-item-problem.ts'
import { businessItemQueries } from './business-item-queries.ts'

/** Why restoring the item was refused, and whether it can come back as a draft instead. */
interface Refusal {
  message: string
  canRestoreAsDraft: boolean
}

/**
 * A BusinessItem in the trash, found by its ID, since an item outside the trash may have
 * its canonical ID. It shows as it is, with when it was deleted, and can't be edited until
 * it's restored. When another item has its canonical ID or rank, it offers to restore it
 * as a draft. Once it's out of the trash, however that happened, the page goes to the
 * item's own, at its canonical ID, or among the drafts, for a draft.
 */
export function TrashedBusinessItemPage({ id }: { id: string }) {
  const intl = useIntl()
  const toasts = useToasts()
  const { data: item, refetch } = useSuspenseQuery(businessItemQueries.byId(id))
  const restore = useRestoreBusinessItem()
  const [refusal, setRefusal] = useState<Refusal>()

  async function bringBack(current: BusinessItem, asDraft: boolean) {
    setRefusal(undefined)
    const result = await restore.mutateAsync({ item: current, asDraft })
    // Either way, the item has left the trash, and the page follows it.
    if (result.ok) {
      toasts.add(
        {
          title: intl.formatMessage(
            asDraft
              ? businessItemRestoredMessages.restoredAsDraftToast
              : businessItemRestoredMessages.restoredToast,
            { item: businessItemLabel(intl, current) },
          ),
        },
        { timeout: 5000 },
      )
      return
    }
    if (result.problem.code === 'notInTrash') {
      toasts.add(
        {
          title: intl.formatMessage({
            id: 'businessItems.trash.alreadyRestored',
            defaultMessage: 'This business item was already restored.',
          }),
        },
        { timeout: 5000 },
      )
      void refetch()
      return
    }

    if (result.problem.code === 'preconditionFailed') {
      // It changed elsewhere, which the page then shows, so that the user can try again
      // with the newer version.
      void refetch()
      setRefusal({
        message: intl.formatMessage(businessItemMessages.changedSinceLoaded),
        canRestoreAsDraft: false,
      })
      return
    }
    setRefusal({
      message: businessItemProblemMessage(intl, result.problem),
      canRestoreAsDraft: result.problem.code === 'restoreConflict',
    })
  }

  if (item === null) {
    return (
      <Page>
        <BackToTrashLink />
        <BusinessItemNotFoundHeading />
        <p>{intl.formatMessage(businessItemMessages.notFoundById)}</p>
      </Page>
    )
  }

  if (item.deletedAt === null) {
    return <Navigate {...businessItemAddress(item)} replace />
  }

  return (
    <Page>
      <BackToTrashLink />
      <BusinessItemHeading item={item} />
      <p>
        {intl.formatMessage(
          {
            id: 'businessItems.item.inTrash',
            defaultMessage: 'In the trash since {when}. Restore it to edit it.',
          },
          {
            when: intl.formatDate(item.deletedAt, {
              dateStyle: 'medium',
              timeStyle: 'short',
            }),
          },
        )}
      </p>
      {refusal === undefined ? null : <p role="alert">{refusal.message}</p>}
      <BusinessItemFields item={item} />
      <div className="flex flex-wrap gap-3">
        {refusal?.canRestoreAsDraft ? (
          <Button
            isPending={restore.isPending}
            onPress={() => {
              void bringBack(item, true)
            }}
          >
            <RestoreIcon />
            {intl.formatMessage(businessItemMessages.restoreAsDraft)}
          </Button>
        ) : (
          <Button
            isPending={restore.isPending}
            onPress={() => {
              void bringBack(item, false)
            }}
          >
            <RestoreIcon />
            {intl.formatMessage(businessItemMessages.restore)}
          </Button>
        )}
      </div>
    </Page>
  )
}
