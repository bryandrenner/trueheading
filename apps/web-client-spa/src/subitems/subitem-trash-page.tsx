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
 * The business item's subitem trash: the subitems that its users deleted, with the latest
 * first, and when each was deleted, each of which opens at its page, by its ID, since a
 * subitem outside the trash may have its canonical ID, where it's restored. Nothing purges
 * the trash yet, so it promises no date. When the item isn't at the address, it shows
 * `absent`, as the item's own page does.
 */
export function SubitemTrashPage({
  item,
  absent,
}: Pick<BusinessItemAtAddress, 'item' | 'absent'>) {
  return item === null ? absent : <SubitemTrash businessItem={item} />
}

function SubitemTrash({ businessItem }: { businessItem: BusinessItem }) {
  const intl = useIntl()
  const list = useInfiniteQuery(subitemQueries.trash(businessItem.id))
  const status = useRef<HTMLParagraphElement>(null)
  const trashed = list.data?.pages.flatMap((page) => page.items)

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
        {intl.formatMessage(subitemMessages.trashHeading)}
      </PageHeading>
      <p>
        {intl.formatMessage(
          {
            id: 'subitems.trash.intro',
            defaultMessage:
              'Subitems that you delete wait here. {isRestorable, select, true {Open one to restore it.} other {Restore the business item, then open one to restore it.}}',
          },
          { isRestorable: String(businessItem.deletedAt === null) },
        )}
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
          count: trashed?.length,
          hasMore: list.hasNextPage,
        })}
      </p>
      {trashed !== undefined && trashed.length > 0 ? (
        <TrashTable businessItem={businessItem} trashed={trashed} />
      ) : trashed?.length === 0 ? (
        <p>
          {intl.formatMessage({
            id: 'subitems.trash.empty',
            defaultMessage: 'This business item’s subitem trash is empty.',
          })}
        </p>
      ) : null}
      {list.isError ? (
        <p role="alert">
          {intl.formatMessage({
            id: 'subitems.trash.failed',
            defaultMessage:
              "We couldn't load this business item's subitem trash. Please try again in a moment.",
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
            id: 'subitems.trash.retry',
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
            id: 'subitems.trash.loadMore',
            defaultMessage: 'Load more',
          })}
        </Button>
      ) : null}
    </Page>
  )
}

function TrashTable({
  businessItem,
  trashed,
}: {
  businessItem: BusinessItem
  trashed: Subitem[]
}) {
  const intl = useIntl()
  const navigate = useNavigate()
  const notSet = intl.formatMessage(subitemMessages.notSet)
  return (
    <Table aria-label={intl.formatMessage(subitemMessages.trashHeading)}>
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
        <TableHead id="deletedAt">
          {intl.formatMessage({
            id: 'subitems.trash.deletedAt',
            defaultMessage: 'Deleted',
          })}
        </TableHead>
      </TableHeader>
      <TableBody items={trashed}>
        {(subitem) => (
          <TableRow
            onAction={() => {
              void navigate(subitemAddress(businessItem, subitem))
            }}
          >
            <TableCell>
              <RouterLink {...subitemAddress(businessItem, subitem)}>
                {subitemLabel(intl, subitem)}
              </RouterLink>
            </TableCell>
            <TableCell className="max-w-64 truncate">
              {subitem.name ?? notSet}
            </TableCell>
            <TableCell>
              {subitem.month === null
                ? notSet
                : formatMonth(intl, subitem.month)}
            </TableCell>
            <TableCell>
              {subitem.deletedAt === null
                ? null
                : intl.formatDate(subitem.deletedAt, {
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
      id: 'subitems.trash.loading',
      defaultMessage: 'Loading the subitem trash…',
    })
  }
  if (count === undefined || count === 0) {
    return ''
  }
  return hasMore
    ? intl.formatMessage(
        {
          id: 'subitems.trash.countWithMore',
          defaultMessage:
            '{count, plural, one {# subitem shown.} other {# subitems shown.}} There are more to load.',
        },
        { count },
      )
    : intl.formatMessage(
        {
          id: 'subitems.trash.count',
          defaultMessage:
            '{count, plural, one {# subitem shown.} other {# subitems shown.}}',
        },
        { count },
      )
}
