import { Button, LinkButton } from '@bryandrenner/ui/components/button'
import { useQuery } from '@tanstack/react-query'
import { createLink } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import type { BusinessItem } from '../business-item-form.ts'
import { businessItemQuery } from '../business-item-query.ts'

// So that following it stays in the SPA, and its `to` is checked against the routes.
const RouterLinkButton = createLink(LinkButton)

/**
 * A BusinessItem, found by its canonical ID, ignoring case, with when it starts and ends,
 * in the browser's time zone, and who wrote it, when, and on what device. A draft says
 * so in text, and each field it leaves out shows as not set.
 */
export function BusinessItemPage({ canonicalId }: { canonicalId: string }) {
  const intl = useIntl()
  const item = useQuery(businessItemQuery(canonicalId))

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

  return <ItemDetails item={item.data} />
}

function ItemDetails({ item }: { item: BusinessItem }) {
  const intl = useIntl()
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
        <h1 className="text-2xl font-medium">
          {item.name ?? item.canonicalId}
        </h1>
        {item.draft ? <DraftBadge /> : null}
      </div>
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
      <div className="flex gap-3">
        <RouterLinkButton to="/items/new">
          {intl.formatMessage({
            id: 'businessItems.item.addAnother',
            defaultMessage: 'Add another item',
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

// In text, so that it doesn't rely on color alone.
function DraftBadge() {
  const intl = useIntl()
  return (
    <span className="rounded-md border border-border px-2 py-0.5 text-sm font-medium text-muted-foreground">
      {intl.formatMessage({
        id: 'businessItems.item.draft',
        defaultMessage: 'Draft',
      })}
    </span>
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
