import { Button } from '@workspace/ui/components/button'
import { RestoreIcon } from '@workspace/ui/components/icons'
import { Page } from '@workspace/ui/components/page'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Navigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import type { BusinessItem } from '../business-items/business-item.ts'
import type { BusinessItemAtAddress } from '../business-items/business-item-at-address.ts'
import { useToasts } from '../shell/toasts.ts'
import type { Subitem } from './subitem.ts'
import { subitemAddress } from './subitem-address.ts'
import { BackToSubitemTrashLink } from './subitem-back-link.tsx'
import {
  SubitemFields,
  SubitemHeading,
  SubitemNotFound,
} from './subitem-details.tsx'
import { subitemLabel } from './subitem-label.ts'
import { subitemMessages, subitemRestoredMessages } from './subitem-messages.ts'
import { useRestoreSubitem } from './subitem-mutations.ts'
import { subitemProblemMessage } from './subitem-problem.ts'
import { subitemQueries } from './subitem-queries.ts'

/**
 * The page of the business item's subitem in the trash with the ID, since a subitem
 * outside the trash may have its canonical ID, under whichever of the item's addresses
 * it's opened at. Once it's out of the trash, however that happened, it goes to the
 * subitem's own address. When the item isn't at the address, it shows `absent`, as the
 * item's own page does.
 */
export function TrashedSubitemPage({
  item,
  absent,
  id,
}: Pick<BusinessItemAtAddress, 'item' | 'absent'> & {
  /** The subitem's ID, as the address has it. */
  id: string
}) {
  return item === null ? (
    absent
  ) : (
    <TrashedSubitemAtId key={id} businessItem={item} id={id} />
  )
}

function TrashedSubitemAtId({
  businessItem,
  id,
}: {
  businessItem: BusinessItem
  id: string
}) {
  const { data: subitem, refetch } = useSuspenseQuery(
    subitemQueries.byId(businessItem.id, id),
  )

  if (subitem === null) {
    return (
      <SubitemNotFound
        backLink={<BackToSubitemTrashLink item={businessItem} />}
      />
    )
  }
  if (subitem.deletedAt === null) {
    return <Navigate {...subitemAddress(businessItem, subitem)} replace />
  }
  return (
    <TrashedSubitem
      businessItem={businessItem}
      subitem={subitem}
      deletedAt={subitem.deletedAt}
      refetch={refetch}
    />
  )
}

/** Why restoring the subitem was refused, and whether it can come back as a draft instead. */
interface Refusal {
  message: string
  canRestoreAsDraft: boolean
}

/**
 * A subitem in the trash, as it is, with when it was deleted, which can't be edited until
 * it's restored. When another subitem has its canonical ID or month, it offers to restore
 * it as a draft. While its business item is in the trash too, it's only shown.
 */
function TrashedSubitem({
  businessItem,
  subitem,
  deletedAt,
  refetch,
}: {
  businessItem: BusinessItem
  subitem: Subitem
  /** When it was deleted, which a subitem in the trash has. */
  deletedAt: string
  /** Fetches the subitem again, such as when it changed elsewhere. */
  refetch: () => unknown
}) {
  const intl = useIntl()
  const toasts = useToasts()
  const restore = useRestoreSubitem(businessItem)
  const [refusal, setRefusal] = useState<Refusal>()

  async function bringBack(current: Subitem, asDraft: boolean) {
    setRefusal(undefined)
    const result = await restore.mutateAsync({ subitem: current, asDraft })
    // Either way, the subitem has left the trash, and the page follows it.
    if (result.ok) {
      toasts.add(
        {
          title: intl.formatMessage(
            asDraft
              ? subitemRestoredMessages.restoredAsDraftToast
              : subitemRestoredMessages.restoredToast,
            { subitem: subitemLabel(intl, current) },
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
            id: 'subitems.trash.alreadyRestored',
            defaultMessage: 'This subitem was already restored.',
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
        message: intl.formatMessage(subitemMessages.changedSinceLoaded),
        canRestoreAsDraft: false,
      })
      return
    }
    setRefusal({
      message: subitemProblemMessage(intl, result.problem),
      canRestoreAsDraft: result.problem.code === 'restoreConflict',
    })
  }

  return (
    <Page>
      <BackToSubitemTrashLink item={businessItem} />
      <SubitemHeading subitem={subitem} />
      <p>
        {intl.formatMessage(
          {
            id: 'subitems.item.inTrash',
            defaultMessage:
              'In the trash since {when}.{isRestorable, select, true { Restore it to edit it.} other {}}',
          },
          {
            when: intl.formatDate(deletedAt, {
              dateStyle: 'medium',
              timeStyle: 'short',
            }),
            isRestorable: String(businessItem.deletedAt === null),
          },
        )}
      </p>
      {businessItem.deletedAt === null ? null : (
        <p>{intl.formatMessage(subitemMessages.businessItemInTrash)}</p>
      )}
      {refusal === undefined ? null : <p role="alert">{refusal.message}</p>}
      <SubitemFields subitem={subitem} />
      {/* As a business item in the trash takes no new subitem, none of its subitems is
          restored there. */}
      {businessItem.deletedAt !== null ? null : (
        <div className="flex flex-wrap gap-3">
          {refusal?.canRestoreAsDraft ? (
            <Button
              isPending={restore.isPending}
              onPress={() => {
                void bringBack(subitem, true)
              }}
            >
              <RestoreIcon />
              {intl.formatMessage(subitemMessages.restoreAsDraft)}
            </Button>
          ) : (
            <Button
              isPending={restore.isPending}
              onPress={() => {
                void bringBack(subitem, false)
              }}
            >
              <RestoreIcon />
              {intl.formatMessage(subitemMessages.restore)}
            </Button>
          )}
        </div>
      )}
    </Page>
  )
}
