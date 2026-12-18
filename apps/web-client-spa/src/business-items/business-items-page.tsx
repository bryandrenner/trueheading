import { Button } from '@workspace/ui/components/button'
import { AddIcon, DraftsIcon, TrashIcon } from '@workspace/ui/components/icons'
import { Page, PageHeading } from '@workspace/ui/components/page'
import { useTableColumns } from '@workspace/ui/hooks/use-table-columns'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useRef } from 'react'
import { type IntlShape, useIntl } from 'react-intl'
import { RouterLink, RouterLinkButton } from '../router-links.ts'
import type { DataColumn } from '../tables/data-column.ts'
import { DataTable, type DataTableSorting } from '../tables/data-table.tsx'
import { TableToolbar } from '../tables/table-toolbar.tsx'
import type { BusinessItem } from './business-item.ts'
import { businessItemAddress } from './business-item-address.ts'
import { businessItemColumns } from './business-item-columns.tsx'
import { BusinessItemFilters } from './business-item-filters.tsx'
import {
  type BusinessItemListSearch,
  hasFilters,
  primarySort,
  SORT_FIELDS,
  sortBy,
} from './business-item-list.ts'
import {
  businessItemCountMessages,
  businessItemMessages,
} from './business-item-messages.ts'
import { businessItemQueries } from './business-item-queries.ts'

// In this browser, for every tab and visit, as `useTableColumns` keeps it.
const COLUMNS_STORAGE_KEY = 'businessItems.list.columns'

/**
 * The team's finished BusinessItems, in a table, which a user sorts by a column, filters,
 * and loads more of, and whose columns they choose and resize. The URL keeps the sort and
 * the filters, so that reloading or sharing it keeps the view, and the browser keeps the
 * columns. Each row opens its item. Drafts, and the trash, are each listed on a page of
 * their own.
 */
export function BusinessItemsPage({
  search,
  onSearchChange,
}: {
  search: BusinessItemListSearch
  onSearchChange: (search: BusinessItemListSearch) => void
}) {
  const intl = useIntl()
  const navigate = useNavigate()
  const columns = listColumns(intl)
  const tableColumns = useTableColumns(COLUMNS_STORAGE_KEY, columns)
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
      <TableToolbar
        // Always there, so that assistive technology announces each change to it.
        status={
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
        }
        columns={columns}
        tableColumns={tableColumns}
        isTableShown={items !== undefined && items.length > 0}
      />
      {items !== undefined && items.length > 0 ? (
        <DataTable
          label={listHeading(intl)}
          columns={columns}
          tableColumns={tableColumns}
          items={items}
          sorting={listSorting(search, onSearchChange)}
          onOpen={(item) => {
            void navigate(businessItemAddress(item))
          }}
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

// Each sorts the list, and those that say when an item was added and changed start
// hidden.
function listColumns(intl: IntlShape): DataColumn<BusinessItem>[] {
  const columns = businessItemColumns(intl)
  return [
    columns.canonicalId,
    columns.name,
    columns.start,
    columns.end,
    columns.measure,
    columns.rank,
    columns.tier,
    { ...columns.createdAt, isHiddenByDefault: true },
    { ...columns.updatedAt, isHiddenByDefault: true },
  ].map((column) => ({ ...column, allowsSorting: true }))
}

// The list is sorted as the URL says, and sorting it by a column changes the URL.
function listSorting(
  search: BusinessItemListSearch,
  onSearchChange: (search: BusinessItemListSearch) => void,
): DataTableSorting {
  const { field, isDescending } = primarySort(search.sort)
  return {
    descriptor: {
      column: field,
      direction: isDescending ? 'descending' : 'ascending',
    },
    onChange: ({ column, direction }) => {
      const sortField = SORT_FIELDS.find((known) => known === column)
      if (sortField === undefined) {
        throw new Error(`The list can't be sorted by ${String(column)}.`)
      }
      onSearchChange({
        ...search,
        sort: sortBy(search.sort, sortField, direction === 'descending'),
      })
    },
  }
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
