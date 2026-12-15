import { Button } from '@workspace/ui/components/button'
import { RestoreIcon } from '@workspace/ui/components/icons'
import { Page } from '@workspace/ui/components/page'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Navigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { useToasts } from '../shell/toasts.ts'
import type { BusinessItem } from './business-item.ts'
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

/**
 * A BusinessItem in the trash, found by its ID, since an item outside the trash may have
 * its canonical ID. It shows as it is, with when it was deleted, and can't be edited until
 * it's restored. Once it's out of the trash, however that happened, the page goes to the
 * item's own, at its canonical ID.
 */
export function TrashedBusinessItemPage({ id }: { id: string }) {
  const intl = useIntl()
  const toasts = useToasts()
  const { data: item, refetch } = useSuspenseQuery(businessItemQueries.byId(id))
  const restore = useRestoreBusinessItem()
  const [refusal, setRefusal] = useState<string>()

  async function bringBack(current: BusinessItem) {
    setRefusal(undefined)
    const result = await restore.mutateAsync(current)
    // Either way, the item has left the trash, and the page follows it.
    if (result.ok) {
      toasts.add(
        {
          title: intl.formatMessage(
            businessItemRestoredMessages.restoredToast,
            {
              canonicalId: current.canonicalId,
            },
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
      setRefusal(intl.formatMessage(businessItemMessages.changedSinceLoaded))
      return
    }
    setRefusal(businessItemProblemMessage(intl, result.problem))
  }

  if (item === null) {
    return (
      <Page>
        <BackToTrashLink />
        <BusinessItemNotFoundHeading />
        <p>
          {intl.formatMessage({
            id: 'businessItems.trashedItem.notFound',
            defaultMessage: 'No business item of yours has this ID.',
          })}
        </p>
      </Page>
    )
  }

  if (item.deletedAt === null) {
    return (
      <Navigate
        to="/business-items/$canonicalId"
        params={{ canonicalId: item.canonicalId }}
        replace
      />
    )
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
      {refusal === undefined ? null : <p role="alert">{refusal}</p>}
      <BusinessItemFields item={item} />
      <div className="flex flex-wrap gap-3">
        <Button
          isPending={restore.isPending}
          onPress={() => {
            void bringBack(item)
          }}
        >
          <RestoreIcon />
          {intl.formatMessage(businessItemMessages.restore)}
        </Button>
      </div>
    </Page>
  )
}
