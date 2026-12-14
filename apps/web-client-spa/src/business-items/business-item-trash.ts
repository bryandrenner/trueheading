import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import { attempt, type Result } from '../api/problem.ts'
import { publicApi } from '../api/public-api.ts'
import { useToasts } from '../shell/toasts.ts'
import type { BusinessItem } from './business-item.ts'
import { businessItemQueryKey } from './business-item-query.ts'

/**
 * Moves a BusinessItem to the trash, and back, each naming the version that it was given,
 * so that neither changes a newer one unknowingly. Each keeps what the web client has of
 * the item, and of the lists, up to date.
 */
export function useBusinessItemTrash() {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const toasts = useToasts()
  const navigate = useNavigate()

  function remember(item: BusinessItem) {
    queryClient.setQueryData(businessItemQueryKey(item.canonicalId), item)
    // The list, and the trash, which each now have it, or not.
    void queryClient.invalidateQueries({ queryKey: ['businessItems', 'list'] })
  }

  async function trash(item: BusinessItem): Promise<Result<BusinessItem>> {
    const result = await attempt(() =>
      publicApi.DELETE('/business-items/{id}', {
        params: {
          path: { id: item.id },
          header: { 'If-Match': `"${String(item.version)}"` },
        },
      }),
    )
    if (result.ok) {
      remember(result.data)
    }
    return result
  }

  async function restore(item: BusinessItem): Promise<Result<BusinessItem>> {
    const result = await attempt(() =>
      publicApi.POST('/business-items/{id}/restore', {
        params: {
          path: { id: item.id },
          header: { 'If-Match': `"${String(item.version)}"` },
        },
      }),
    )
    if (result.ok) {
      remember(result.data)
    }
    return result
  }

  /**
   * Restores an item that the user has just deleted, from the toast that says so, which
   * may outlive the page that deleted it, and says how it went in another.
   */
  async function undo(trashed: BusinessItem) {
    const result = await restore(trashed)
    if (result.ok) {
      toasts.add(
        {
          title: intl.formatMessage(
            {
              id: 'businessItems.trash.restoredToast',
              defaultMessage: 'Restored {canonicalId}.',
            },
            { canonicalId: trashed.canonicalId },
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
            "We couldn't restore {canonicalId}. You'll find it in the trash.",
        },
        { canonicalId: trashed.canonicalId },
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

  /** Says that the item is in the trash, with an Undo, which restores it. */
  function offerUndo(trashed: BusinessItem) {
    toasts.add({
      title: intl.formatMessage(
        {
          id: 'businessItems.trash.movedToast',
          defaultMessage: 'Moved {canonicalId} to the trash.',
        },
        { canonicalId: trashed.canonicalId },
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

  return { trash, restore, offerUndo }
}
