import { Button } from '@workspace/ui/components/button'
import { AddIcon, DraftsIcon, TrashIcon } from '@workspace/ui/components/icons'
import { useTableColumns } from '@workspace/ui/hooks/use-table-columns'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useId, useRef } from 'react'
import { type IntlShape, useIntl } from 'react-intl'
import type { BusinessItem } from '../business-items/business-item.ts'
import { RouterLink, RouterLinkButton } from '../router-links.ts'
import type { DataColumn } from '../tables/data-column.ts'
import { DataTable } from '../tables/data-table.tsx'
import { TableToolbar } from '../tables/table-toolbar.tsx'
import type { Subitem } from './subitem.ts'
import {
  newSubitemAddress,
  subitemAddress,
  subitemDraftsAddress,
  subitemTrashAddress,
} from './subitem-address.ts'
import { subitemMessages } from './subitem-messages.ts'
import { subitemColumns } from './subitem-columns.tsx'
import { subitemQueries } from './subitem-queries.ts'

// In this browser, for every tab and visit, and for every business item, as
// `useTableColumns` keeps it.
const COLUMNS_STORAGE_KEY = 'subitems.list.columns'

/**
 * The business item's finished subitems, by month, in a table that the user loads more
 * of, each linked to its page under the business item's address, and links to its
 * subitem drafts and its subitem trash. Outside the trash, it offers adding one. The business item's page is of
 * use without them, so the section shows that they're loading, or failed, itself.
 */
export function SubitemList({ businessItem }: { businessItem: BusinessItem }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const columns = listColumns(intl, businessItem)
  const tableColumns = useTableColumns(COLUMNS_STORAGE_KEY, columns)
  const headingId = useId()
  const list = useInfiniteQuery(subitemQueries.byMonth(businessItem.id))
  const status = useRef<HTMLParagraphElement>(null)
  const subitems = list.data?.pages.flatMap((page) => page.items)
  // A business item in the trash can't be changed, its subitems included.
  const takesSubitems = businessItem.deletedAt === null

  async function loadMore() {
    const { hasNextPage } = await list.fetchNextPage()
    if (!hasNextPage) {
      // The button goes once there's no more, and would take the focus with it.
      status.current?.focus()
    }
  }

  return (
    <section
      aria-labelledby={headingId}
      className="flex w-full flex-col items-start gap-3"
    >
      <div className="flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h2 id={headingId} className="text-lg font-medium">
          {intl.formatMessage(subitemMessages.heading)}
        </h2>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <RouterLink
            {...subitemDraftsAddress(businessItem)}
            aria-label={intl.formatMessage(subitemMessages.draftsHeading)}
          >
            <DraftsIcon />
            {intl.formatMessage(subitemMessages.draftsLink)}
          </RouterLink>
          <RouterLink
            {...subitemTrashAddress(businessItem)}
            aria-label={intl.formatMessage(subitemMessages.trashHeading)}
          >
            <TrashIcon />
            {intl.formatMessage(subitemMessages.trashLink)}
          </RouterLink>
          {takesSubitems && subitems?.length !== 0 ? (
            <AddSubitemLink businessItem={businessItem} />
          ) : null}
        </div>
      </div>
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
              count: subitems?.length,
              hasMore: list.hasNextPage,
            })}
          </p>
        }
        columns={columns}
        tableColumns={tableColumns}
        isTableShown={subitems !== undefined && subitems.length > 0}
      />
      {subitems !== undefined && subitems.length > 0 ? (
        <DataTable
          label={intl.formatMessage(subitemMessages.heading)}
          columns={columns}
          tableColumns={tableColumns}
          items={subitems}
          onOpen={(subitem) => {
            void navigate(subitemAddress(businessItem, subitem))
          }}
        />
      ) : subitems?.length === 0 ? (
        <>
          <p>
            {intl.formatMessage({
              id: 'subitems.list.empty',
              defaultMessage: 'This business item has no subitems.',
            })}
          </p>
          {takesSubitems ? (
            <AddSubitemLink businessItem={businessItem} />
          ) : null}
        </>
      ) : null}
      {list.isError ? (
        <p role="alert">
          {intl.formatMessage({
            id: 'subitems.list.failed',
            defaultMessage:
              "We couldn't load this business item's subitems. Please try again in a moment.",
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
            id: 'subitems.list.retry',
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
            id: 'subitems.list.loadMore',
            defaultMessage: 'Load more subitems',
          })}
        </Button>
      ) : null}
    </section>
  )
}

function AddSubitemLink({ businessItem }: { businessItem: BusinessItem }) {
  const intl = useIntl()
  return (
    <RouterLinkButton {...newSubitemAddress(businessItem)} variant="outline">
      <AddIcon />
      {intl.formatMessage(subitemMessages.add)}
    </RouterLinkButton>
  )
}

// When each was added and last changed start hidden.
function listColumns(
  intl: IntlShape,
  businessItem: BusinessItem,
): DataColumn<Subitem>[] {
  const columns = subitemColumns(intl, businessItem)
  return [
    columns.canonicalId,
    columns.name,
    columns.month,
    { ...columns.createdAt, isHiddenByDefault: true },
    { ...columns.updatedAt, isHiddenByDefault: true },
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
      id: 'subitems.list.loading',
      defaultMessage: 'Loading the subitems…',
    })
  }
  if (count === undefined || count === 0) {
    return ''
  }
  return hasMore
    ? intl.formatMessage(
        {
          id: 'subitems.list.countWithMore',
          defaultMessage:
            '{count, plural, one {# subitem shown.} other {# subitems shown.}} There are more to load.',
        },
        { count },
      )
    : intl.formatMessage(
        {
          id: 'subitems.list.count',
          defaultMessage:
            '{count, plural, one {# subitem shown.} other {# subitems shown.}}',
        },
        { count },
      )
}
