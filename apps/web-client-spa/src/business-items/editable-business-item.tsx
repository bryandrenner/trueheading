import { Button } from '@workspace/ui/components/button'
import { AddIcon, DeleteIcon, EditIcon } from '@workspace/ui/components/icons'
import { Page } from '@workspace/ui/components/page'
import { useNavigate } from '@tanstack/react-router'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { type IntlShape, useIntl } from 'react-intl'
import { type Problem, problemMessage } from '../api/problem.ts'
import { RouterLinkButton } from '../router-links.ts'
import { useToasts } from '../shell/toasts.ts'
import { newSubitemAddress } from '../subitems/subitem-address.ts'
import { subitemMessages } from '../subitems/subitem-messages.ts'
import type { BusinessItem } from './business-item.ts'
import { businessItemAddress } from './business-item-address.ts'
import { BackFromItemLink } from './business-item-back-links.tsx'
import {
  BusinessItemFields,
  BusinessItemHeading,
} from './business-item-details.tsx'
import { BusinessItemEditor } from './business-item-editor.tsx'
import { businessItemMessages } from './business-item-messages.ts'
import { useTrashBusinessItem } from './business-item-mutations.ts'
import { useTrashToast } from './business-item-trash-toast.ts'

/**
 * The page of a BusinessItem outside the trash, finished or a draft, which the user edits
 * in place, then sees again. Saving it as a draft, or finishing it, moves its page, which
 * the user goes to. Deleting it moves it to the trash, and goes to where it was listed,
 * with a toast that undoes it.
 *
 * While the user edits it, the editor stays, whatever is fetched meanwhile, since it saves
 * over only the version that editing started from, and says when that's no longer the
 * latest. Otherwise, the page shows `absent` once the item isn't here.
 */
export function EditableBusinessItem({
  item,
  absent,
  refetch,
}: {
  /** The item, as it's fetched, or `null` once this page no longer shows it. */
  item: BusinessItem | null
  /** What the page shows when it doesn't show the item, such as that it's not found. */
  absent: ReactNode
  /** Fetches the item again, such as when it changed elsewhere. */
  refetch: () => unknown
}) {
  const intl = useIntl()
  const navigate = useNavigate()
  const toasts = useToasts()
  const trash = useTrashBusinessItem()
  const showTrashToast = useTrashToast()
  // The item as it was when editing started, rather than as it's fetched, so that saving
  // can't overwrite a newer version unknowingly, and nothing fetched takes the form away.
  // The editor follows any newer version that the user reloads.
  const [editing, setEditing] = useState<BusinessItem>()
  const [lastChange, setLastChange] = useState<LastChange>()
  const [refusal, setRefusal] = useState<string>()

  function saved(before: BusinessItem, after: BusinessItem) {
    if (after.draft === before.draft) {
      setEditing(undefined)
      setLastChange('saved')
      return
    }

    // Its page is at another address now. The editor stays until it's left, rather than
    // this page showing what it no longer does.
    toasts.add(
      { title: intl.formatMessage(businessItemMessages.saved) },
      { timeout: 5000 },
    )
    void navigate({
      ...businessItemAddress(after),
      replace: true,
      // The form still holds what was saved.
      ignoreBlocker: true,
    })
  }

  async function moveToTrash(current: BusinessItem) {
    setRefusal(undefined)
    const result = await trash.mutateAsync(current)
    if (result.ok) {
      showTrashToast(result.data)
      void navigate({
        to: current.draft ? '/business-items/~/drafts' : '/business-items',
      })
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
        onSaved={(after) => {
          saved(editing, after)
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
    return absent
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
  const subitemsHeadingId = useId()

  // Since the form, which had the focus, is gone.
  useEffect(() => {
    if (lastChange !== undefined) {
      heading.current?.focus()
    }
  }, [lastChange])

  return (
    <Page>
      <BackFromItemLink item={item} />
      <BusinessItemHeading item={item} ref={heading} />
      {lastChange === 'saved' ? (
        <p role="status">{intl.formatMessage(businessItemMessages.saved)}</p>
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
      <section
        aria-labelledby={subitemsHeadingId}
        className="flex w-full flex-col items-start gap-3"
      >
        <h2 id={subitemsHeadingId} className="text-lg font-medium">
          {intl.formatMessage(subitemMessages.heading)}
        </h2>
        <RouterLinkButton {...newSubitemAddress(item)} variant="outline">
          <AddIcon />
          {intl.formatMessage(subitemMessages.add)}
        </RouterLinkButton>
      </section>
    </Page>
  )
}
