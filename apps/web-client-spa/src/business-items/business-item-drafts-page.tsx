import { Button } from '@workspace/ui/components/button'
import { Page, PageHeading } from '@workspace/ui/components/page'
import { useTableColumns } from '@workspace/ui/hooks/use-table-columns'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useRef } from 'react'
import { type IntlShape, useIntl } from 'react-intl'
import type { DataColumn } from '../tables/data-column.ts'
import { DataTable } from '../tables/data-table.tsx'
import { TableToolbar } from '../tables/table-toolbar.tsx'
import type { BusinessItem } from './business-item.ts'
import { BackToBusinessItemsLink } from './business-item-back-links.tsx'
import { businessItemAddress } from './business-item-address.ts'
import { businessItemColumns } from './business-item-columns.tsx'
import {
  businessItemCountMessages,
  businessItemMessages,
} from './business-item-messages.ts'
import { businessItemQueries } from './business-item-queries.ts'

// In this browser, for every tab and visit, as `useTableColumns` keeps it.
const COLUMNS_STORAGE_KEY = 'businessItems.drafts.columns'

/**
 * The team's drafts outside the trash, with the latest changed first, each of which opens
 * at its page, by its ID, since a finished item may have its canonical ID. The list of
 * business items has only finished ones.
 */
export function BusinessItemDraftsPage() {
  const intl = useIntl()
  const navigate = useNavigate()
  const columns = draftsColumns(intl)
  const tableColumns = useTableColumns(COLUMNS_STORAGE_KEY, columns)
  const list = useInfiniteQuery(businessItemQueries.drafts())
  const status = useRef<HTMLParagraphElement>(null)
  const items = list.data?.pages.flatMap((page) => page.items)

  async function loadMore() {
    const { hasNextPage } = await list.fetchNextPage()
    if (!hasNextPage) {
      // The button goes once there's no more, and would take the focus with it.
      status.current?.focus()
    }
  }

  return (
    <Page width="wide">
      <BackToBusinessItemsLink />
      <PageHeading>{draftsHeading(intl)}</PageHeading>
      <p>
        {intl.formatMessage({
          id: 'businessItems.drafts.intro',
          defaultMessage:
            'Business items that you save as drafts wait here until you finish them.',
        })}
      </p>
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
              isLoading: list.isPending,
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
          label={draftsHeading(intl)}
          columns={columns}
          tableColumns={tableColumns}
          items={items}
          onOpen={(item) => {
            void navigate(businessItemAddress(item))
          }}
        />
      ) : items?.length === 0 ? (
        <p>
          {intl.formatMessage({
            id: 'businessItems.drafts.empty',
            defaultMessage: 'You have no drafts.',
          })}
        </p>
      ) : null}
      {list.isError ? (
        <p role="alert">
          {intl.formatMessage({
            id: 'businessItems.drafts.failed',
            defaultMessage:
              "We couldn't load your drafts. Please try again in a moment.",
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
      ) : list.hasNextPage ? (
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

// When each was last changed, as the drafts are listed, and, hidden, when each was added.
function draftsColumns(intl: IntlShape): DataColumn<BusinessItem>[] {
  const columns = businessItemColumns(intl)
  return [
    columns.canonicalId,
    columns.name,
    columns.updatedAt,
    { ...columns.createdAt, isHiddenByDefault: true },
  ]
}

function draftsHeading(intl: IntlShape): string {
  return intl.formatMessage(businessItemMessages.draftsHeading)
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
      id: 'businessItems.drafts.loading',
      defaultMessage: 'Loading your drafts…',
    })
  }
  if (count === undefined) {
    return ''
  }
  return hasMore
    ? intl.formatMessage(businessItemCountMessages.countWithMore, { count })
    : intl.formatMessage(businessItemCountMessages.count, { count })
}
