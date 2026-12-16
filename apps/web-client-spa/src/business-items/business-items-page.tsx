import { Button } from '@workspace/ui/components/button'
import { AddIcon, DraftsIcon, TrashIcon } from '@workspace/ui/components/icons'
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
import { RouterLink, RouterLinkButton } from '../router-links.ts'
import type { BusinessItem } from './business-item.ts'
import { businessItemAddress } from './business-item-address.ts'
import { businessItemLabel } from './business-item-label.ts'
import { BusinessItemFilters } from './business-item-filters.tsx'
import {
  type BusinessItemListSearch,
  hasFilters,
  primarySort,
  SORT_FIELDS,
  type SortField,
  sortBy,
} from './business-item-list.ts'
import {
  businessItemCountMessages,
  businessItemMessages,
} from './business-item-messages.ts'
import { businessItemQueries } from './business-item-queries.ts'

/**
 * The team's finished BusinessItems, in a table, which a user sorts by a column, filters,
 * and loads more of. The URL keeps the sort and the filters, so that reloading or sharing
 * it keeps the view. Drafts, and the trash, are each listed on a page of their own.
 */
export function BusinessItemsPage({
  search,
  onSearchChange,
}: {
  search: BusinessItemListSearch
  onSearchChange: (search: BusinessItemListSearch) => void
}) {
  const intl = useIntl()
  const list = useInfiniteQuery(businessItemQueries.list(search))
  const status = useRef<HTMLParagraphElement>(null)
  const items = list.data?.pages.flatMap((page) => page.items)
  // Not of another search's items, which it shows until this one's arrive.
  const hasNone = items?.length === 0 && !list.isPlaceholderData
  const isEmpty = hasNone && !hasFilters(search)

  async function loadMore() {
    const { hasNextPage } = await list.fetchNextPage()
    if (!hasNextPage) {
      // The button goes once there's no more, and would take the focus with it.
      status.current?.focus()
    }
  }

  return (
    <Page width="wide">
      <div className="flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <PageHeading>{listHeading(intl)}</PageHeading>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {/* Links, rather than buttons, since each goes to a page, and changes nothing. */}
          <RouterLink to="/business-items/~/drafts">
            <DraftsIcon />
            {intl.formatMessage(businessItemMessages.draftsHeading)}
          </RouterLink>
          <RouterLink to="/business-items/~/trash">
            <TrashIcon />
            {intl.formatMessage(businessItemMessages.trashHeading)}
          </RouterLink>
          {isEmpty ? null : <AddItemLink />}
        </div>
      </div>
      <BusinessItemFilters search={search} onSearchChange={onSearchChange} />
      {/* Always there, so that assistive technology announces each change to it. */}
      <p
        ref={status}
        role="status"
        tabIndex={-1}
        className="text-sm text-muted-foreground"
      >
        {statusMessage(intl, {
          isLoading: list.isPending || list.isPlaceholderData,
          count: items?.length,
          hasMore: list.hasNextPage,
        })}
      </p>
      {items !== undefined && items.length > 0 ? (
        <ItemsTable
          items={items}
          search={search}
          onSearchChange={onSearchChange}
        />
      ) : isEmpty ? (
        <>
          <p>
            {intl.formatMessage({
              id: 'businessItems.list.empty',
              defaultMessage: 'You have no finished business items yet.',
            })}
          </p>
          <AddItemLink />
        </>
      ) : hasNone ? (
        <p>
          {intl.formatMessage({
            id: 'businessItems.list.noMatches',
            defaultMessage: 'No business items match these filters.',
          })}
        </p>
      ) : null}
      {list.isError ? (
        <p role="alert">
          {intl.formatMessage({
            id: 'businessItems.list.failed',
            defaultMessage:
              "We couldn't load your business items. Please try again in a moment.",
          })}
        </p>
      ) : null}
      {list.isError && !list.isFetchNextPageError ? (
        <Button
          onPress={() => {
            void list.refetch()
          }}
        >
          {intl.formatMessage(businessItemMessages.retry)}
        </Button>
      ) : list.hasNextPage && !list.isPlaceholderData ? (
        <Button
          variant="outline"
          isPending={list.isFetchingNextPage}
          onPress={() => {
            void loadMore()
          }}
        >
          {intl.formatMessage(businessItemMessages.loadMore)}
        </Button>
      ) : null}
    </Page>
  )
}

function AddItemLink() {
  const intl = useIntl()
  return (
    <RouterLinkButton to="/business-items/~/new">
      <AddIcon />
      {intl.formatMessage(businessItemMessages.add)}
    </RouterLinkButton>
  )
}

function ItemsTable({
  items,
  search,
  onSearchChange,
}: {
  items: BusinessItem[]
  search: BusinessItemListSearch
  onSearchChange: (search: BusinessItemListSearch) => void
}) {
  const intl = useIntl()
  const navigate = useNavigate()
  const { field, isDescending } = primarySort(search.sort)

  return (
    <Table
      aria-label={listHeading(intl)}
      sortDescriptor={{
        column: field,
        direction: isDescending ? 'descending' : 'ascending',
      }}
      onSortChange={({ column, direction }) => {
        onSearchChange({
          ...search,
          sort: sortBy(
            search.sort,
            column as SortField,
            direction === 'descending',
          ),
        })
      }}
    >
      <TableHeader>
        {SORT_FIELDS.map((column) => (
          <TableHead
            key={column}
            id={column}
            allowsSorting
            isRowHeader={column === 'canonicalId'}
          >
            {columnLabel(intl, column)}
          </TableHead>
        ))}
      </TableHeader>
      <TableBody items={items}>
        {(item) => (
          <TableRow
            onAction={() => {
              void navigate(businessItemAddress(item))
            }}
          >
            <TableCell>
              <RouterLinkButton
                {...businessItemAddress(item)}
                variant="link"
                className="h-auto px-0"
              >
                {businessItemLabel(intl, item)}
              </RouterLinkButton>
            </TableCell>
            <TableCell className="max-w-64 truncate">
              {item.name ?? notSet(intl)}
            </TableCell>
            <TableCell>{dateTime(intl, item.start)}</TableCell>
            <TableCell>{dateTime(intl, item.end)}</TableCell>
            <TableCell>{item.measure ?? notSet(intl)}</TableCell>
            <TableCell>
              {item.rank === null ? notSet(intl) : intl.formatNumber(item.rank)}
            </TableCell>
            <TableCell>{item.tier ?? notSet(intl)}</TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  )
}

function listHeading(intl: IntlShape): string {
  return intl.formatMessage(businessItemMessages.listHeading)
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
      id: 'businessItems.list.loading',
      defaultMessage: 'Loading your business items…',
    })
  }
  if (count === undefined) {
    return ''
  }
  return hasMore
    ? intl.formatMessage(businessItemCountMessages.countWithMore, { count })
    : intl.formatMessage(businessItemCountMessages.count, { count })
}

function columnLabel(intl: IntlShape, field: SortField): string {
  switch (field) {
    case 'canonicalId':
      return intl.formatMessage(businessItemMessages.canonicalId)
    case 'name':
      return intl.formatMessage(businessItemMessages.name)
    case 'start':
      return intl.formatMessage(businessItemMessages.start)
    case 'end':
      return intl.formatMessage(businessItemMessages.end)
    case 'measure':
      return intl.formatMessage(businessItemMessages.measure)
    case 'rank':
      return intl.formatMessage(businessItemMessages.rank)
    case 'tier':
      return intl.formatMessage(businessItemMessages.tier)
  }
}

// Only a draft leaves a field out, and this list has none, though an item's type allows it.
function notSet(intl: IntlShape): string {
  return intl.formatMessage(businessItemMessages.notSet)
}

function dateTime(intl: IntlShape, value: string | null): string {
  return value === null
    ? notSet(intl)
    : intl.formatDate(value, { dateStyle: 'medium', timeStyle: 'short' })
}
