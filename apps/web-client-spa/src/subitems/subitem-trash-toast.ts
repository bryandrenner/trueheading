import { useNavigate } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import type { BusinessItem } from '../business-items/business-item.ts'
import { useToasts } from '../shell/toasts.ts'
import type { Subitem } from './subitem.ts'
import { subitemTrashAddress } from './subitem-address.ts'
import { subitemLabel } from './subitem-label.ts'
import { subitemRestoredMessages } from './subitem-messages.ts'
import { useRestoreSubitem } from './subitem-mutations.ts'

/**
 * Shows the toast that says a subitem of the business item is in the trash, with an Undo,
 * which restores it.
 */
export function useSubitemTrashToast(
  businessItem: BusinessItem,
): (trashed: Subitem) => void {
  const intl = useIntl()
  const toasts = useToasts()
  const navigate = useNavigate()
  const { mutateAsync: restore } = useRestoreSubitem(businessItem)

  /**
   * Restores a subitem that the user has just deleted, from the toast that says so, which
   * may outlive the page that deleted it, and says how it went in another.
   */
  async function undo(trashed: Subitem) {
    // As it was, since the user has only just deleted it.
    const result = await restore({ subitem: trashed, asDraft: false })
    if (result.ok) {
      toasts.add(
        {
          title: intl.formatMessage(subitemRestoredMessages.restoredToast, {
            subitem: subitemLabel(intl, trashed),
          }),
        },
        { timeout: 5000 },
      )
      return
    }

    toasts.add({
      title: intl.formatMessage(
        {
          id: 'subitems.trash.undoFailed',
          defaultMessage:
            "We couldn't restore {subitem}. You'll find it in the subitem trash.",
        },
        { subitem: subitemLabel(intl, trashed) },
      ),
      action: {
        label: intl.formatMessage({
          id: 'subitems.trash.open',
          defaultMessage: 'Open the subitem trash',
        }),
        onAction: () => {
          void navigate(subitemTrashAddress(businessItem))
        },
      },
    })
  }

  return (trashed) => {
    toasts.add({
      title: intl.formatMessage(
        {
          id: 'subitems.trash.movedToast',
          defaultMessage: 'Moved {subitem} to the trash.',
        },
        { subitem: subitemLabel(intl, trashed) },
      ),
      // With no timeout, as an action's toast mustn't have, so that every user has the
      // time to undo it.
      action: {
        label: intl.formatMessage({
          id: 'subitems.trash.undo',
          defaultMessage: 'Undo',
        }),
        onAction: () => {
          void undo(trashed)
        },
      },
    })
  }
}
