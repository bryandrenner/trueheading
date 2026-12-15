import { Button } from '@workspace/ui/components/button'
import { AddIcon, DeleteIcon, EditIcon } from '@workspace/ui/components/icons'
import { Page } from '@workspace/ui/components/page'
import { useSuspenseQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { type IntlShape, useIntl } from 'react-intl'
import { type Problem, problemMessage } from '../api/problem.ts'
import { RouterLink, RouterLinkButton } from '../router-links.ts'
import { useToasts } from '../shell/toasts.ts'
import type { BusinessItem } from './business-item.ts'
import { BackToBusinessItemsLink } from './business-item-back-links.tsx'
import {
  BusinessItemFields,
  BusinessItemHeading,
  BusinessItemNotFoundHeading,
} from './business-item-details.tsx'
import { BusinessItemEditor } from './business-item-editor.tsx'
import { businessItemMessages } from './business-item-messages.ts'
import { useTrashBusinessItem } from './business-item-mutations.ts'
import { businessItemQueries } from './business-item-queries.ts'
import { useTrashToast } from './business-item-trash-toast.ts'

/**
 * A BusinessItem outside the trash, found by its canonical ID, ignoring case. A draft
 * says so in text. The user edits it in place, then sees it again. Deleting it moves it
 * to the trash, and goes to the list, with a toast that undoes it. An item in the trash
 * has a page of its own, by its ID, which `TrashedBusinessItemPage` shows.
 */
export function BusinessItemPage({ canonicalId }: { canonicalId: string }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const toasts = useToasts()
  const { data: item, refetch } = useSuspenseQuery(
    businessItemQueries.byCanonicalId(canonicalId),
  )
  const trash = useTrashBusinessItem()
  const showTrashToast = useTrashToast()
  // The item as it was when editing started, rather than as it's fetched, so that saving
  // can't overwrite a newer version unknowingly, and nothing fetched takes the form away.
  // The editor follows any newer version that the user reloads.
  const [editing, setEditing] = useState<BusinessItem>()
  const [lastChange, setLastChange] = useState<LastChange>()
  const [refusal, setRefusal] = useState<string>()

  async function moveToTrash(current: BusinessItem) {
    setRefusal(undefined)
    const result = await trash.mutateAsync(current)
    if (result.ok) {
      showTrashToast(result.data)
      void navigate({ to: '/business-items' })
      return
    }

    if (result.problem.code === 'inTrash') {
      // Someone else moved it there, so its page is there now.
      toasts.add(
        {
          title: intl.formatMessage({
            id: 'businessItems.trash.alreadyTrashed',
            defaultMessage:
              'This business item was already moved to the trash.',
          }),
        },
        { timeout: 5000 },
      )
      void navigate({
        to: '/business-items/~/trash/$id',
        params: { id: current.id },
        replace: true,
      })
      return
    }

    // It changed elsewhere, which the page then shows, so that the user can try again
    // with the newer version.
    if (result.problem.code === 'preconditionFailed') {
      void refetch()
    }
    setRefusal(refusalMessage(intl, result.problem))
  }

  if (editing !== undefined) {
    return (
      <BusinessItemEditor
        item={editing}
        onSaved={() => {
          setEditing(undefined)
          setLastChange('saved')
        }}
        onCancel={() => {
          setEditing(undefined)
          setLastChange('cancelled')
          // It may have changed elsewhere, such as when saving was refused.
          void refetch()
        }}
      />
    )
  }

  if (item === null) {
    return (
      <Page>
        <BackToBusinessItemsLink />
        <BusinessItemNotFoundHeading />
        <p>
          {intl.formatMessage(
            {
              id: 'businessItems.item.notFound',
              defaultMessage:
                'No business item of yours has the canonical ID {canonicalId}. If you deleted it, look in the <trash>trash</trash>.',
            },
            {
              canonicalId,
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

  return (
    <ItemDetails
      item={item}
      lastChange={lastChange}
      refusal={refusal}
      isDeleting={trash.isPending}
      onEdit={() => {
        setRefusal(undefined)
        setEditing(item)
      }}
      onDelete={() => {
        void moveToTrash(item)
      }}
    />
  )
}

/** How the user last changed the item on this page, if they have. */
type LastChange = 'saved' | 'cancelled'

function refusalMessage(intl: IntlShape, problem: Problem): string {
  return problem.code === 'preconditionFailed'
    ? intl.formatMessage(businessItemMessages.changedSinceLoaded)
    : problemMessage(intl, problem)
}

function ItemDetails({
  item,
  lastChange,
  refusal,
  isDeleting,
  onEdit,
  onDelete,
}: {
  item: BusinessItem
  /** How the user last changed it, if they have, on this page. */
  lastChange: LastChange | undefined
  /** Why deleting it was refused, if it was. */
  refusal: string | undefined
  isDeleting: boolean
  onEdit: () => void
  onDelete: () => void
}) {
  const intl = useIntl()
  const heading = useRef<HTMLHeadingElement>(null)

  // Since the form, which had the focus, is gone.
  useEffect(() => {
    if (lastChange !== undefined) {
      heading.current?.focus()
    }
  }, [lastChange])

  return (
    <Page>
      <BackToBusinessItemsLink />
      <BusinessItemHeading item={item} ref={heading} />
      {lastChange === 'saved' ? (
        <p role="status">
          {intl.formatMessage({
            id: 'businessItems.edit.saved',
            defaultMessage: 'Your changes are saved.',
          })}
        </p>
      ) : null}
      {refusal === undefined ? null : <p role="alert">{refusal}</p>}
      <BusinessItemFields item={item} />
      <div className="flex flex-wrap gap-3">
        <Button onPress={onEdit}>
          <EditIcon />
          {intl.formatMessage({
            id: 'businessItems.item.edit',
            defaultMessage: 'Edit',
          })}
        </Button>
        {/* Rather than asking first, since the toast that says so undoes it. */}
        <Button variant="destructive" isPending={isDeleting} onPress={onDelete}>
          <DeleteIcon />
          {intl.formatMessage({
            id: 'businessItems.item.delete',
            defaultMessage: 'Delete',
          })}
        </Button>
      </div>
    </Page>
  )
}
