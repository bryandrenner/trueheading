import { PageHeading } from '@workspace/ui/components/page'
import type { ReactNode, Ref } from 'react'
import { useIntl } from 'react-intl'
import { ItemHeadingRow } from '../item-heading-row.tsx'
import type { BusinessItem } from './business-item.ts'
import { BusinessItemDraftBadge } from './business-item-draft-badge.tsx'
import { businessItemLabel } from './business-item-label.ts'
import { businessItemMessages } from './business-item-messages.ts'

// What an item's page shows of it, whether it's in the trash or not.

/**
 * The item's name, or, for a draft without one, its canonical ID, or that it's untitled,
 * and whether it's a draft, with what the page can do to it on the same line, at its end.
 */
export function BusinessItemHeading({
  item,
  actions,
  ref,
}: {
  item: BusinessItem
  /** The page's buttons for the item, such as Edit and Delete, if it has any. */
  actions?: ReactNode
  /** So that the page can focus it, once what had the focus is gone. */
  ref?: Ref<HTMLHeadingElement>
}) {
  const intl = useIntl()
  return (
    <ItemHeadingRow actions={actions}>
      <PageHeading ref={ref} tabIndex={-1}>
        {item.name ?? businessItemLabel(intl, item)}
      </PageHeading>
      {item.draft ? <BusinessItemDraftBadge /> : null}
    </ItemHeadingRow>
  )
}

/**
 * Every field of the item, with when it starts and ends, in the browser's time zone, and
 * who wrote it, when, and on what device. Each field that a draft leaves out shows as not
 * set.
 */
export function BusinessItemFields({ item }: { item: BusinessItem }) {
  const intl = useIntl()
  const dateTime = (value: string) =>
    intl.formatDate(value, { dateStyle: 'medium', timeStyle: 'short' })
  const notSet = intl.formatMessage(businessItemMessages.notSet)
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
    <dl className="grid w-full grid-cols-[max-content_1fr] gap-x-6 gap-y-3">
      <Detail term={intl.formatMessage(businessItemMessages.canonicalId)}>
        {item.canonicalId ?? notSet}
      </Detail>
      <Detail term={intl.formatMessage(businessItemMessages.start)}>
        {item.start === null ? notSet : dateTime(item.start)}
      </Detail>
      <Detail term={intl.formatMessage(businessItemMessages.end)}>
        {item.end === null ? notSet : dateTime(item.end)}
      </Detail>
      <Detail term={intl.formatMessage(businessItemMessages.measure)}>
        {item.measure ?? notSet}
      </Detail>
      <Detail term={intl.formatMessage(businessItemMessages.rank)}>
        {item.rank === null ? notSet : intl.formatNumber(item.rank)}
      </Detail>
      <Detail term={intl.formatMessage(businessItemMessages.tier)}>
        {item.tier ?? notSet}
      </Detail>
      {item.notes === null ? null : (
        <Detail term={intl.formatMessage(businessItemMessages.notes)}>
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
      <Detail term={intl.formatMessage(businessItemMessages.updated)}>
        {written(item.updatedAt, item.updatedDevice)}
      </Detail>
    </dl>
  )
}

/** The heading of the page for an item that isn't found. */
export function BusinessItemNotFoundHeading() {
  const intl = useIntl()
  return (
    <PageHeading>
      {intl.formatMessage({
        id: 'businessItems.item.notFound.heading',
        defaultMessage: 'Business item not found',
      })}
    </PageHeading>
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
