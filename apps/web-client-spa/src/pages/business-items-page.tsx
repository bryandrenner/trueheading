import { Button, LinkButton } from '@bryandrenner/ui/components/button'
import { AddIcon, TrashIcon } from '@bryandrenner/ui/components/icons'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@bryandrenner/ui/components/table'
import { useInfiniteQuery } from '@tanstack/react-query'
import { createLink } from '@tanstack/react-router'
import { useRef } from 'react'
import { type IntlShape, useIntl } from 'react-intl'
import type { BusinessItem } from '../business-item-form.ts'
import {
  type BusinessItemListSearch,
  hasFilters,
  primarySort,
  SORT_FIELDS,
  type SortField,
  sortBy,
} from '../business-item-list.ts'
import { BusinessItemFilters } from '../business-item-filters.tsx'
import { businessItemsQuery } from '../business-items-query.ts'
import { DraftBadge } from '../draft-badge.tsx'

// So that following it stays in the SPA, and its `to` is checked against the routes.
const RouterLinkButton = createLink(LinkButton)

/**
 * The team's BusinessItems, in a table, which a user sorts by a column, filters, and loads
 * more of. The URL keeps the sort and the filters, so that reloading or sharing it keeps
 * the view.
 */
export function BusinessItemsPage({
  search,
  onSearchChange,
}: {
  search: BusinessItemListSearch
  onSearchChange: (search: BusinessItemListSearch) => void
}) {
  const intl = useIntl()
  const list = useInfiniteQuery(businessItemsQuery(search))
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
    <main className="mx-auto flex max-w-5xl flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-medium">{listHeading(intl)}</h1>
      <div className="flex flex-wrap gap-3">
        {isEmpty ? null : <AddItemLink />}
        <RouterLinkButton to="/items/trash" variant="outline">
          <TrashIcon />
          {intl.formatMessage({
            id: 'businessItems.trash.heading',
            defaultMessage: 'Trash',
          })}
        </RouterLinkButton>
        <RouterLinkButton to="/" variant="outline">
          {intl.formatMessage({
            id: 'businessItems.item.home',
            defaultMessage: 'Home',
          })}
        </RouterLinkButton>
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
              defaultMessage: 'You have no business items yet.',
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
          {intl.formatMessage({
            id: 'businessItems.list.retry',
            defaultMessage: 'Try again',
          })}
        </Button>
      ) : list.hasNextPage && !list.isPlaceholderData ? (
        <Button
          variant="outline"
          isPending={list.isFetchingNextPage}
          onPress={() => {
            void loadMore()
          }}
        >
          {intl.formatMessage({
            id: 'businessItems.list.loadMore',
            defaultMessage: 'Load more',
          })}
        </Button>
      ) : null}
    </main>
  )
}

function AddItemLink() {
  const intl = useIntl()
  return (
    <RouterLinkButton to="/items/new">
      <AddIcon />
      {intl.formatMessage({
        id: 'businessItems.addItem',
        defaultMessage: 'Add a business item',
      })}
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
          <TableRow>
            <TableCell>
              <RouterLinkButton
                to="/items/$canonicalId"
                params={{ canonicalId: item.canonicalId }}
                variant="link"
                className="h-auto px-0"
              >
                {item.canonicalId}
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
            <TableCell>{item.draft ? <DraftBadge /> : null}</TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  )
}

function listHeading(intl: IntlShape): string {
  return intl.formatMessage({
    id: 'businessItems.list.heading',
    defaultMessage: 'Business items',
  })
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
    ? intl.formatMessage(
        {
          id: 'businessItems.list.countWithMore',
          defaultMessage:
            '{count, plural, one {# business item shown.} other {# business items shown.}} There are more to load.',
        },
        { count },
      )
    : intl.formatMessage(
        {
          id: 'businessItems.list.count',
          defaultMessage:
            '{count, plural, one {# business item shown.} other {# business items shown.}}',
        },
        { count },
      )
}

function columnLabel(intl: IntlShape, field: SortField): string {
  switch (field) {
    case 'canonicalId':
      return intl.formatMessage({
        id: 'businessItems.canonicalId.label',
        defaultMessage: 'Canonical ID',
      })
    case 'name':
      return intl.formatMessage({
        id: 'businessItems.name.label',
        defaultMessage: 'Name',
      })
    case 'start':
      return intl.formatMessage({
        id: 'businessItems.start.label',
        defaultMessage: 'Start',
      })
    case 'end':
      return intl.formatMessage({
        id: 'businessItems.end.label',
        defaultMessage: 'End',
      })
    case 'measure':
      return intl.formatMessage({
        id: 'businessItems.measure.label',
        defaultMessage: 'Measure',
      })
    case 'rank':
      return intl.formatMessage({
        id: 'businessItems.rank.label',
        defaultMessage: 'Rank',
      })
    case 'tier':
      return intl.formatMessage({
        id: 'businessItems.tier.label',
        defaultMessage: 'Tier',
      })
    case 'draft':
      return intl.formatMessage({
        id: 'businessItems.draft.column',
        defaultMessage: 'Draft',
      })
  }
}

// Only a draft leaves a field out.
function notSet(intl: IntlShape): string {
  return intl.formatMessage({
    id: 'businessItems.item.notSet',
    defaultMessage: 'Not set',
  })
}

function dateTime(intl: IntlShape, value: string | null): string {
  return value === null
    ? notSet(intl)
    : intl.formatDate(value, { dateStyle: 'medium', timeStyle: 'short' })
}
