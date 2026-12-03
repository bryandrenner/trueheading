import { Button, LinkButton } from '@bryandrenner/ui/components/button'
import {
  AddIcon,
  DeleteIcon,
  EditIcon,
  RestoreIcon,
  TrashIcon,
} from '@bryandrenner/ui/components/icons'
import { useQuery } from '@tanstack/react-query'
import { createLink, useNavigate } from '@tanstack/react-router'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { type IntlShape, useIntl } from 'react-intl'
import { BusinessItemEditor } from '../business-item-editor.tsx'
import type { BusinessItem } from '../business-item-form.ts'
import { businessItemQuery } from '../business-item-query.ts'
import { useBusinessItemTrash } from '../business-item-trash.ts'
import { DraftBadge } from '../draft-badge.tsx'
import { type Problem, problemMessage } from '../problem.ts'

// So that following it stays in the SPA, and its `to` is checked against the routes.
const RouterLinkButton = createLink(LinkButton)

/**
 * A BusinessItem, found by its canonical ID, ignoring case, with when it starts and ends,
 * in the browser's time zone, and who wrote it, when, and on what device. A draft says
 * so in text, and each field it leaves out shows as not set. The user edits it in place,
 * then sees it again. Deleting it moves it to the trash, and goes to the list, with a toast
 * that undoes it. An item in the trash shows as it is, with when it was deleted, and
 * can't be edited until it's restored.
 */
export function BusinessItemPage({ canonicalId }: { canonicalId: string }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const item = useQuery(businessItemQuery(canonicalId))
  const { trash, restore, offerUndo } = useBusinessItemTrash()
  // The item as it was when editing started, rather than as it's fetched, so that saving
  // can't overwrite a newer version unknowingly, and nothing fetched takes the form away.
  // The editor follows any newer version that the user reloads.
  const [editing, setEditing] = useState<BusinessItem>()
  const [lastChange, setLastChange] = useState<LastChange>()
  const [isMoving, setMoving] = useState(false)
  const [refusal, setRefusal] = useState<string>()

  async function moveToTrash(current: BusinessItem) {
    setMoving(true)
    setRefusal(undefined)
    const result = await trash(current)
    setMoving(false)
    if (result.ok) {
      offerUndo(result.data)
      void navigate({ to: '/items' })
      return
    }
    refuse(result.problem)
  }

  async function bringBack(current: BusinessItem) {
    setMoving(true)
    setRefusal(undefined)
    const result = await restore(current)
    setMoving(false)
    if (result.ok) {
      setLastChange('restored')
      return
    }
    refuse(result.problem)
  }

  function refuse(problem: Problem) {
    // It changed elsewhere, which the page then shows, so that the user can try again
    // with the newer version, or sees that there's nothing to do.
    if (CHANGED_ELSEWHERE.includes(problem.code)) {
      void item.refetch()
    }
    setRefusal(refusalMessage(intl, problem))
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
          void item.refetch()
        }}
      />
    )
  }

  if (item.isError) {
    return (
      <Page>
        <p role="alert">
          {intl.formatMessage({
            id: 'businessItems.item.failed',
            defaultMessage:
              "We couldn't load this business item. Please try again in a moment.",
          })}
        </p>
        <Button
          onPress={() => {
            void item.refetch()
          }}
        >
          {intl.formatMessage({
            id: 'businessItems.item.retry',
            defaultMessage: 'Try again',
          })}
        </Button>
      </Page>
    )
  }

  if (item.isPending) {
    return (
      <Page>
        <p role="status">
          {intl.formatMessage({
            id: 'businessItems.item.loading',
            defaultMessage: 'Loading the business item…',
          })}
        </p>
      </Page>
    )
  }

  if (item.data === null) {
    return (
      <Page>
        <h1 className="text-2xl font-medium">
          {intl.formatMessage({
            id: 'businessItems.item.notFound.heading',
            defaultMessage: 'Business item not found',
          })}
        </h1>
        <p>
          {intl.formatMessage(
            {
              id: 'businessItems.item.notFound',
              defaultMessage:
                'No business item of yours has the canonical ID {canonicalId}.',
            },
            { canonicalId },
          )}
        </p>
        <RouterLinkButton to="/items/new">
          <AddIcon />
          {intl.formatMessage({
            id: 'businessItems.addItem',
            defaultMessage: 'Add a business item',
          })}
        </RouterLinkButton>
      </Page>
    )
  }

  const current = item.data
  return (
    <ItemDetails
      item={current}
      lastChange={lastChange}
      refusal={refusal}
      isMoving={isMoving}
      onEdit={() => {
        setRefusal(undefined)
        setEditing(current)
      }}
      onDelete={() => {
        void moveToTrash(current)
      }}
      onRestore={() => {
        void bringBack(current)
      }}
    />
  )
}

/** How the user last changed the item on this page, if they have. */
type LastChange = 'saved' | 'cancelled' | 'restored'

// The codes of a refusal that means the item changed, or moved, since it was loaded.
const CHANGED_ELSEWHERE = ['preconditionFailed', 'inTrash', 'notInTrash']

function refusalMessage(intl: IntlShape, problem: Problem): string {
  switch (problem.code) {
    case 'preconditionFailed':
      return intl.formatMessage({
        id: 'businessItems.trash.changed',
        defaultMessage:
          'This business item changed after you loaded it, so nothing was done. Check it, then try again.',
      })
    case 'inTrash':
      return intl.formatMessage({
        id: 'businessItems.trash.alreadyTrashed',
        defaultMessage: 'This business item was already moved to the trash.',
      })
    case 'notInTrash':
      return intl.formatMessage({
        id: 'businessItems.trash.alreadyRestored',
        defaultMessage: 'This business item was already restored.',
      })
    default:
      return problemMessage(intl, problem)
  }
}

function ItemDetails({
  item,
  lastChange,
  refusal,
  isMoving,
  onEdit,
  onDelete,
  onRestore,
}: {
  item: BusinessItem
  /** How the user last changed it, if they have, on this page. */
  lastChange: LastChange | undefined
  /** Why deleting or restoring it was refused, if it was. */
  refusal: string | undefined
  /** Whether it's being deleted or restored. */
  isMoving: boolean
  onEdit: () => void
  onDelete: () => void
  onRestore: () => void
}) {
  const intl = useIntl()
  const heading = useRef<HTMLHeadingElement>(null)
  const isInTrash = item.deletedAt !== null

  // Since the form, or the button that restored it, which had the focus, is gone.
  useEffect(() => {
    if (lastChange !== undefined) {
      heading.current?.focus()
    }
  }, [lastChange])

  const dateTime = (value: string) =>
    intl.formatDate(value, { dateStyle: 'medium', timeStyle: 'short' })
  // Only a draft leaves a field out.
  const notSet = intl.formatMessage({
    id: 'businessItems.item.notSet',
    defaultMessage: 'Not set',
  })
  const written = (at: string, device: string | null) =>
    device === null
      ? dateTime(at)
      : intl.formatMessage(
          {
            id: 'businessItems.item.writtenOn',
            defaultMessage: '{when}, on {device}',
          },
          { when: dateTime(at), device },
        )

  return (
    <Page>
      <div className="flex flex-wrap items-center gap-3">
        <h1 ref={heading} tabIndex={-1} className="text-2xl font-medium">
          {item.name ?? item.canonicalId}
        </h1>
        {item.draft ? <DraftBadge /> : null}
      </div>
      {item.deletedAt === null ? null : (
        <p>
          {intl.formatMessage(
            {
              id: 'businessItems.item.inTrash',
              defaultMessage:
                'In the trash since {when}. Restore it to edit it.',
            },
            { when: dateTime(item.deletedAt) },
          )}
        </p>
      )}
      {lastChange === 'saved' ? (
        <p role="status">
          {intl.formatMessage({
            id: 'businessItems.edit.saved',
            defaultMessage: 'Your changes are saved.',
          })}
        </p>
      ) : lastChange === 'restored' && !isInTrash ? (
        <p role="status">
          {intl.formatMessage({
            id: 'businessItems.item.restored',
            defaultMessage: 'Restored from the trash.',
          })}
        </p>
      ) : null}
      {refusal === undefined ? null : <p role="alert">{refusal}</p>}
      <dl className="grid w-full grid-cols-[max-content_1fr] gap-x-6 gap-y-3">
        <Detail
          term={intl.formatMessage({
            id: 'businessItems.canonicalId.label',
            defaultMessage: 'Canonical ID',
          })}
        >
          {item.canonicalId}
        </Detail>
        <Detail
          term={intl.formatMessage({
            id: 'businessItems.start.label',
            defaultMessage: 'Start',
          })}
        >
          {item.start === null ? notSet : dateTime(item.start)}
        </Detail>
        <Detail
          term={intl.formatMessage({
            id: 'businessItems.end.label',
            defaultMessage: 'End',
          })}
        >
          {item.end === null ? notSet : dateTime(item.end)}
        </Detail>
        <Detail
          term={intl.formatMessage({
            id: 'businessItems.measure.label',
            defaultMessage: 'Measure',
          })}
        >
          {item.measure ?? notSet}
        </Detail>
        <Detail
          term={intl.formatMessage({
            id: 'businessItems.rank.label',
            defaultMessage: 'Rank',
          })}
        >
          {item.rank === null ? notSet : intl.formatNumber(item.rank)}
        </Detail>
        <Detail
          term={intl.formatMessage({
            id: 'businessItems.tier.label',
            defaultMessage: 'Tier',
          })}
        >
          {item.tier ?? notSet}
        </Detail>
        {item.notes === null ? null : (
          <Detail
            term={intl.formatMessage({
              id: 'businessItems.notes.term',
              defaultMessage: 'Notes',
            })}
          >
            <span className="whitespace-pre-line">{item.notes}</span>
          </Detail>
        )}
        <Detail
          term={intl.formatMessage({
            id: 'businessItems.item.created',
            defaultMessage: 'Added',
          })}
        >
          {written(item.createdAt, item.createdDevice)}
        </Detail>
        <Detail
          term={intl.formatMessage({
            id: 'businessItems.item.updated',
            defaultMessage: 'Last changed',
          })}
        >
          {written(item.updatedAt, item.updatedDevice)}
        </Detail>
      </dl>
      <div className="flex flex-wrap gap-3">
        {isInTrash ? (
          <>
            <Button isPending={isMoving} onPress={onRestore}>
              <RestoreIcon />
              {intl.formatMessage({
                id: 'businessItems.trash.restore',
                defaultMessage: 'Restore',
              })}
            </Button>
            <RouterLinkButton to="/items/trash" variant="outline">
              <TrashIcon />
              {intl.formatMessage({
                id: 'businessItems.trash.heading',
                defaultMessage: 'Trash',
              })}
            </RouterLinkButton>
          </>
        ) : (
          <>
            <Button onPress={onEdit}>
              <EditIcon />
              {intl.formatMessage({
                id: 'businessItems.item.edit',
                defaultMessage: 'Edit',
              })}
            </Button>
            {/* Rather than asking first, since the toast that says so undoes it. */}
            <Button
              variant="destructive"
              isPending={isMoving}
              onPress={onDelete}
            >
              <DeleteIcon />
              {intl.formatMessage({
                id: 'businessItems.item.delete',
                defaultMessage: 'Delete',
              })}
            </Button>
            <RouterLinkButton to="/items/new" variant="outline">
              <AddIcon />
              {intl.formatMessage({
                id: 'businessItems.item.addAnother',
                defaultMessage: 'Add another business item',
              })}
            </RouterLinkButton>
          </>
        )}
        <RouterLinkButton to="/items" variant="outline">
          {intl.formatMessage({
            id: 'businessItems.list.heading',
            defaultMessage: 'Business items',
          })}
        </RouterLinkButton>
        <RouterLinkButton to="/" variant="outline">
          {intl.formatMessage({
            id: 'businessItems.item.home',
            defaultMessage: 'Home',
          })}
        </RouterLinkButton>
      </div>
    </Page>
  )
}

function Page({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      {children}
    </main>
  )
}

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="font-medium">{term}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  )
}
