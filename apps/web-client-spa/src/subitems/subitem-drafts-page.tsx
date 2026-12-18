import { Button } from '@workspace/ui/components/button'
import { Page, PageHeading } from '@workspace/ui/components/page'
import { useTableColumns } from '@workspace/ui/hooks/use-table-columns'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useRef } from 'react'
import { type IntlShape, useIntl } from 'react-intl'
import type { BusinessItem } from '../business-items/business-item.ts'
import type { BusinessItemAtAddress } from '../business-items/business-item-at-address.ts'
import type { DataColumn } from '../tables/data-column.ts'
import { DataTable } from '../tables/data-table.tsx'
import { TableToolbar } from '../tables/table-toolbar.tsx'
import type { Subitem } from './subitem.ts'
import { subitemAddress } from './subitem-address.ts'
import { BackToBusinessItemLink } from './subitem-back-link.tsx'
import { subitemMessages } from './subitem-messages.ts'
import { subitemColumns } from './subitem-columns.tsx'
import { subitemQueries } from './subitem-queries.ts'

// In this browser, for every tab and visit, and for every business item, as
// `useTableColumns` keeps it.
const COLUMNS_STORAGE_KEY = 'subitems.drafts.columns'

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
  const navigate = useNavigate()
  const columns = draftsColumns(intl, businessItem)
  const tableColumns = useTableColumns(COLUMNS_STORAGE_KEY, columns)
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
              count: drafts?.length,
              hasMore: list.hasNextPage,
            })}
          </p>
        }
        columns={columns}
        tableColumns={tableColumns}
        isTableShown={drafts !== undefined && drafts.length > 0}
      />
      {drafts !== undefined && drafts.length > 0 ? (
        <DataTable
          label={intl.formatMessage(subitemMessages.draftsHeading)}
          columns={columns}
          tableColumns={tableColumns}
          items={drafts}
          onOpen={(subitem) => {
            void navigate(subitemAddress(businessItem, subitem))
          }}
        />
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

// When each was last changed, as the drafts are listed, and, hidden, when each was added.
function draftsColumns(
  intl: IntlShape,
  businessItem: BusinessItem,
): DataColumn<Subitem>[] {
  const columns = subitemColumns(intl, businessItem)
  return [
    columns.canonicalId,
    columns.name,
    columns.month,
    columns.updatedAt,
    { ...columns.createdAt, isHiddenByDefault: true },
  ]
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
