import { Button } from '@workspace/ui/components/button'
import { Page, PageHeading } from '@workspace/ui/components/page'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@workspace/ui/components/table'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useRef } from 'react'
import { type IntlShape, useIntl } from 'react-intl'
import type { BusinessItem } from '../business-items/business-item.ts'
import type { BusinessItemAtAddress } from '../business-items/business-item-at-address.ts'
import { RouterLink } from '../router-links.ts'
import type { Subitem } from './subitem.ts'
import { subitemAddress } from './subitem-address.ts'
import { BackToBusinessItemLink } from './subitem-back-link.tsx'
import { subitemLabel } from './subitem-label.ts'
import { subitemMessages } from './subitem-messages.ts'
import { formatMonth } from './subitem-month.ts'
import { subitemQueries } from './subitem-queries.ts'

/**
 * The business item's subitem drafts, with the latest changed first, each of which opens
 * at its page, by its ID, since a finished subitem may have its canonical ID. The business
 * item's page lists only finished subitems. When the item isn't at the address, it shows
 * `absent`, as the item's own page does.
 */
export function SubitemDraftsPage({
  item,
  absent,
}: Pick<BusinessItemAtAddress, 'item' | 'absent'>) {
  return item === null ? absent : <SubitemDrafts businessItem={item} />
}

function SubitemDrafts({ businessItem }: { businessItem: BusinessItem }) {
  const intl = useIntl()
  const list = useInfiniteQuery(subitemQueries.drafts(businessItem.id))
  const status = useRef<HTMLParagraphElement>(null)
  const drafts = list.data?.pages.flatMap((page) => page.items)

  async function loadMore() {
    const { hasNextPage } = await list.fetchNextPage()
    if (!hasNextPage) {
      // The button goes once there's no more, and would take the focus with it.
      status.current?.focus()
    }
  }

  return (
    <Page width="wide">
      <BackToBusinessItemLink item={businessItem} />
      <PageHeading>
        {intl.formatMessage(subitemMessages.draftsHeading)}
      </PageHeading>
      <p>
        {intl.formatMessage({
          id: 'subitems.drafts.intro',
          defaultMessage:
            'Subitems that you save as drafts wait here until you finish them.',
        })}
      </p>
      {/* Always there, so that assistive technology announces each change to it. */}
      <p
        ref={status}
        role="status"
        tabIndex={-1}
        className="text-sm text-muted-foreground"
      >
        {statusMessage(intl, {
          isLoading: list.isPending,
          count: drafts?.length,
          hasMore: list.hasNextPage,
        })}
      </p>
      {drafts !== undefined && drafts.length > 0 ? (
        <DraftsTable businessItem={businessItem} drafts={drafts} />
      ) : drafts?.length === 0 ? (
        <p>
          {intl.formatMessage({
            id: 'subitems.drafts.empty',
            defaultMessage: 'This business item has no subitem drafts.',
          })}
        </p>
      ) : null}
      {list.isError ? (
        <p role="alert">
          {intl.formatMessage({
            id: 'subitems.drafts.failed',
            defaultMessage:
              "We couldn't load this business item's subitem drafts. Please try again in a moment.",
          })}
        </p>
      ) : null}
      {list.isError && !list.isFetchNextPageError ? (
        <Button
          onPress={() => {
            void list.refetch()
          }}
        >
          {intl.formatMessage({
            id: 'subitems.drafts.retry',
            defaultMessage: 'Try again',
          })}
        </Button>
      ) : list.hasNextPage ? (
        <Button
          variant="outline"
          isPending={list.isFetchingNextPage}
          onPress={() => {
            void loadMore()
          }}
        >
          {intl.formatMessage({
            id: 'subitems.drafts.loadMore',
            defaultMessage: 'Load more drafts',
          })}
        </Button>
      ) : null}
    </Page>
  )
}

function DraftsTable({
  businessItem,
  drafts,
}: {
  businessItem: BusinessItem
  drafts: Subitem[]
}) {
  const intl = useIntl()
  const navigate = useNavigate()
  const notSet = intl.formatMessage(subitemMessages.notSet)
  return (
    <Table aria-label={intl.formatMessage(subitemMessages.draftsHeading)}>
      <TableHeader>
        <TableHead id="canonicalId" isRowHeader>
          {intl.formatMessage(subitemMessages.canonicalId)}
        </TableHead>
        <TableHead id="name">
          {intl.formatMessage(subitemMessages.name)}
        </TableHead>
        <TableHead id="month">
          {intl.formatMessage(subitemMessages.month)}
        </TableHead>
        <TableHead id="updatedAt">
          {intl.formatMessage(subitemMessages.updated)}
        </TableHead>
      </TableHeader>
      <TableBody items={drafts}>
        {(draft) => (
          <TableRow
            onAction={() => {
              void navigate(subitemAddress(businessItem, draft))
            }}
          >
            <TableCell>
              <RouterLink {...subitemAddress(businessItem, draft)}>
                {subitemLabel(intl, draft)}
              </RouterLink>
            </TableCell>
            <TableCell className="max-w-64 truncate">
              {draft.name ?? notSet}
            </TableCell>
            <TableCell>
              {draft.month === null ? notSet : formatMonth(intl, draft.month)}
            </TableCell>
            <TableCell>
              {intl.formatDate(draft.updatedAt, {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  )
}

function statusMessage(
  intl: IntlShape,
  {
    isLoading,
    count,
    hasMore,
  }: { isLoading: boolean; count: number | undefined; hasMore: boolean },
): string {
  if (isLoading) {
    return intl.formatMessage({
      id: 'subitems.drafts.loading',
      defaultMessage: 'Loading the subitem drafts…',
    })
  }
  if (count === undefined || count === 0) {
    return ''
  }
  return hasMore
    ? intl.formatMessage(
        {
          id: 'subitems.drafts.countWithMore',
          defaultMessage:
            '{count, plural, one {# draft shown.} other {# drafts shown.}} There are more to load.',
        },
        { count },
      )
    : intl.formatMessage(
        {
          id: 'subitems.drafts.count',
          defaultMessage:
            '{count, plural, one {# draft shown.} other {# drafts shown.}}',
        },
        { count },
      )
}
