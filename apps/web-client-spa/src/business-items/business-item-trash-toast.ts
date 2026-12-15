import { useNavigate } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import { useToasts } from '../shell/toasts.ts'
import type { BusinessItem } from './business-item.ts'
import { businessItemLabel } from './business-item-label.ts'
import { businessItemRestoredMessages } from './business-item-messages.ts'
import { useRestoreBusinessItem } from './business-item-mutations.ts'

/**
 * Shows the toast that says a BusinessItem is in the trash, with an Undo, which restores
 * it.
 */
export function useTrashToast(): (trashed: BusinessItem) => void {
  const intl = useIntl()
  const toasts = useToasts()
  const navigate = useNavigate()
  const { mutateAsync: restore } = useRestoreBusinessItem()

  /**
   * Restores an item that the user has just deleted, from the toast that says so, which
   * may outlive the page that deleted it, and says how it went in another.
   */
  async function undo(trashed: BusinessItem) {
    // As it was, since the user has only just deleted it.
    const result = await restore({ item: trashed, asDraft: false })
    if (result.ok) {
      toasts.add(
        {
          title: intl.formatMessage(
            businessItemRestoredMessages.restoredToast,
            { item: businessItemLabel(intl, trashed) },
          ),
        },
        { timeout: 5000 },
      )
      return
    }

    toasts.add({
      title: intl.formatMessage(
        {
          id: 'businessItems.trash.undoFailed',
          defaultMessage:
            "We couldn't restore {item}. You'll find it in the trash.",
        },
        { item: businessItemLabel(intl, trashed) },
      ),
      action: {
        label: intl.formatMessage({
          id: 'businessItems.trash.open',
          defaultMessage: 'Open the trash',
        }),
        onAction: () => {
          void navigate({ to: '/business-items/~/trash' })
        },
      },
    })
  }

  return (trashed) => {
    toasts.add({
      title: intl.formatMessage(
        {
          id: 'businessItems.trash.movedToast',
          defaultMessage: 'Moved {item} to the trash.',
        },
        { item: businessItemLabel(intl, trashed) },
      ),
      // With no timeout, as an action's toast mustn't have, so that every user has the
      // time to undo it.
      action: {
        label: intl.formatMessage({
          id: 'businessItems.trash.undo',
          defaultMessage: 'Undo',
        }),
        onAction: () => {
          void undo(trashed)
        },
      },
    })
  }
}
