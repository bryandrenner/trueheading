import { Page, PageHeading } from '@workspace/ui/components/page'
import { useSuspenseQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import type { BusinessItem } from '../business-items/business-item.ts'
import type { BusinessItemAtAddress } from '../business-items/business-item-at-address.ts'
import type { Subitem } from './subitem.ts'
import { BackToBusinessItemLink } from './subitem-back-link.tsx'
import { subitemMessages } from './subitem-messages.ts'
import { formatMonth } from './subitem-month.ts'
import { subitemQueries } from './subitem-queries.ts'

/**
 * The page of the business item's subitem with the canonical ID, ignoring case, under
 * whichever of the item's addresses it's opened at. When the item isn't at the address, it
 * shows `absent`, as the item's own page does.
 */
export function SubitemPage({
  item,
  absent,
  canonicalId,
}: Pick<BusinessItemAtAddress, 'item' | 'absent'> & {
  /** The subitem's canonical ID, as the address has it. */
  canonicalId: string
}) {
  return item === null ? (
    absent
  ) : (
    <SubitemAtCanonicalId businessItem={item} canonicalId={canonicalId} />
  )
}

function SubitemAtCanonicalId({
  businessItem,
  canonicalId,
}: {
  businessItem: BusinessItem
  canonicalId: string
}) {
  const { data: subitem } = useSuspenseQuery(
    subitemQueries.byCanonicalId(businessItem.id, canonicalId),
  )

  return (
    <Page>
      <BackToBusinessItemLink item={businessItem} />
      {subitem === null ? (
        <NotFound canonicalId={canonicalId} />
      ) : (
        <>
          <PageHeading>{subitem.name}</PageHeading>
          <SubitemFields subitem={subitem} />
        </>
      )}
    </Page>
  )
}

function NotFound({ canonicalId }: { canonicalId: string }) {
  const intl = useIntl()
  return (
    <>
      <PageHeading>
        {intl.formatMessage({
          id: 'subitems.notFound.heading',
          defaultMessage: 'Subitem not found',
        })}
      </PageHeading>
      <p>
        {intl.formatMessage(
          {
            id: 'subitems.notFound',
            defaultMessage:
              'This business item has no subitem with the canonical ID {canonicalId}.',
          },
          { canonicalId },
        )}
      </p>
    </>
  )
}

/**
 * Every field of the subitem, with its month in the user's locale, and who wrote it,
 * when, and on what device.
 */
function SubitemFields({ subitem }: { subitem: Subitem }) {
  const intl = useIntl()
  const written = (at: string, device: string | null) => {
    const when = intl.formatDate(at, {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
    return device === null
      ? when
      : intl.formatMessage(
          { id: 'subitems.writtenOn', defaultMessage: '{when}, on {device}' },
          { when, device },
        )
  }

  return (
    <dl className="grid w-full grid-cols-[max-content_1fr] gap-x-6 gap-y-3">
      <Detail term={intl.formatMessage(subitemMessages.canonicalId)}>
        {subitem.canonicalId}
      </Detail>
      <Detail term={intl.formatMessage(subitemMessages.month)}>
        {formatMonth(intl, subitem.month)}
      </Detail>
      <Detail
        term={intl.formatMessage({
          id: 'subitems.created',
          defaultMessage: 'Added',
        })}
      >
        {written(subitem.createdAt, subitem.createdDevice)}
      </Detail>
      <Detail
        term={intl.formatMessage({
          id: 'subitems.updated',
          defaultMessage: 'Last changed',
        })}
      >
        {written(subitem.updatedAt, subitem.updatedDevice)}
      </Detail>
    </dl>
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
