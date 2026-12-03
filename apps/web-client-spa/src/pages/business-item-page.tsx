import { Button, LinkButton } from '@bryandrenner/ui/components/button'
import { useQuery } from '@tanstack/react-query'
import { createLink } from '@tanstack/react-router'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { BusinessItemEditor } from '../business-item-editor.tsx'
import type { BusinessItem } from '../business-item-form.ts'
import { businessItemQuery } from '../business-item-query.ts'
import { DraftBadge } from '../draft-badge.tsx'

// So that following it stays in the SPA, and its `to` is checked against the routes.
const RouterLinkButton = createLink(LinkButton)

/**
 * A BusinessItem, found by its canonical ID, ignoring case, with when it starts and ends,
 * in the browser's time zone, and who wrote it, when, and on what device. A draft says
 * so in text, and each field it leaves out shows as not set. The user edits it in place,
 * then sees it again.
 */
export function BusinessItemPage({ canonicalId }: { canonicalId: string }) {
  const intl = useIntl()
  const item = useQuery(businessItemQuery(canonicalId))
  // The item as it was when editing started, rather than as it's fetched, so that saving
  // can't overwrite a newer version unknowingly, and nothing fetched takes the form away.
  // The editor follows any newer version that the user reloads.
  const [editing, setEditing] = useState<BusinessItem>()
  const [lastEdit, setLastEdit] = useState<'saved' | 'cancelled'>()

  if (editing !== undefined) {
    return (
      <BusinessItemEditor
        item={editing}
        onSaved={() => {
          setEditing(undefined)
          setLastEdit('saved')
        }}
        onCancel={() => {
          setEditing(undefined)
          setLastEdit('cancelled')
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
              "We couldn't load this item. Please try again in a moment.",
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
            defaultMessage: 'Loading the item…',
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
            defaultMessage: 'Item not found',
          })}
        </h1>
        <p>
          {intl.formatMessage(
            {
              id: 'businessItems.item.notFound',
              defaultMessage:
                'No item of yours has the canonical ID {canonicalId}.',
            },
            { canonicalId },
          )}
        </p>
        <RouterLinkButton to="/items/new">
          {intl.formatMessage({
            id: 'businessItems.addItem',
            defaultMessage: 'Add an item',
          })}
        </RouterLinkButton>
      </Page>
    )
  }

  return (
    <ItemDetails
      item={item.data}
      lastEdit={lastEdit}
      onEdit={() => {
        setEditing(item.data ?? undefined)
      }}
    />
  )
}

function ItemDetails({
  item,
  lastEdit,
  onEdit,
}: {
  item: BusinessItem
  /** How editing it ended, if the user has just edited it. */
  lastEdit: 'saved' | 'cancelled' | undefined
  onEdit: () => void
}) {
  const intl = useIntl()
  const heading = useRef<HTMLHeadingElement>(null)

  // Since the form, which had the focus, is gone.
  useEffect(() => {
    if (lastEdit !== undefined) {
      heading.current?.focus()
    }
  }, [lastEdit])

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
      {lastEdit === 'saved' ? (
        <p role="status">
          {intl.formatMessage({
            id: 'businessItems.edit.saved',
            defaultMessage: 'Your changes are saved.',
          })}
        </p>
      ) : null}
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
        <Button onPress={onEdit}>
          {intl.formatMessage({
            id: 'businessItems.item.edit',
            defaultMessage: 'Edit',
          })}
        </Button>
        <RouterLinkButton to="/items/new" variant="outline">
          {intl.formatMessage({
            id: 'businessItems.item.addAnother',
            defaultMessage: 'Add another item',
          })}
        </RouterLinkButton>
        <RouterLinkButton to="/items" variant="outline">
          {intl.formatMessage({
            id: 'businessItems.list.heading',
            defaultMessage: 'Your items',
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
