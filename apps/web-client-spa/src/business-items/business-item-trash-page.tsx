import { Button } from '@workspace/ui/components/button'
import { RestoreIcon } from '@workspace/ui/components/icons'
import { Page, PageHeading } from '@workspace/ui/components/page'
import {
  type TableColumns,
  useTableColumns,
} from '@workspace/ui/hooks/use-table-columns'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import { type IntlShape, useIntl } from 'react-intl'
import type { DataColumn } from '../tables/data-column.ts'
import { DataTable } from '../tables/data-table.tsx'
import { TableToolbar } from '../tables/table-toolbar.tsx'
import type { BusinessItem } from './business-item.ts'
import { businessItemAddress } from './business-item-address.ts'
import { businessItemColumns } from './business-item-columns.tsx'
import { businessItemLabel } from './business-item-label.ts'
import { BackToBusinessItemsLink } from './business-item-back-links.tsx'
import {
  businessItemCountMessages,
  businessItemMessages,
} from './business-item-messages.ts'
import { useRestoreBusinessItem } from './business-item-mutations.ts'
import { businessItemProblemMessage } from './business-item-problem.ts'
import { businessItemQueries } from './business-item-queries.ts'

// In this browser, for every tab and visit, as `useTableColumns` keeps it.
const COLUMNS_STORAGE_KEY = 'businessItems.trash.columns'

/**
 * What the page last said about restoring an item, if anything, and, when another item
 * has its canonical ID or rank, the item, which it offers to restore as a draft.
 */
type Outcome =
  | { kind: 'restored'; label: string; asDraft: boolean }
  | {
      kind: 'refused'
      message: string
      restorableAsDraft: BusinessItem | undefined
    }

/**
 * The team's trash: the BusinessItems that its users deleted, with the latest first, and
 * when each was deleted, each of which a user restores as it was, or, when another item
 * has its canonical ID or rank, as a draft. Nothing purges the trash yet, so it promises
 * no date.
 */
export function BusinessItemTrashPage() {
  const intl = useIntl()
  const navigate = useNavigate()
  const list = useInfiniteQuery(businessItemQueries.trash())
  const restore = useRestoreBusinessItem()
  const status = useRef<HTMLParagraphElement>(null)
  const [outcome, setOutcome] = useState<Outcome>()
  const items = list.data?.pages.flatMap((page) => page.items)
  const columns = trashColumns(intl)
  const tableColumns = useTableColumns(COLUMNS_STORAGE_KEY, columns)

  async function loadMore() {
    const { hasNextPage } = await list.fetchNextPage()
    if (!hasNextPage) {
      // The button goes once there's no more, and would take the focus with it.
      status.current?.focus()
    }
  }

  async function bringBack(item: BusinessItem, asDraft: boolean) {
    const result = await restore.mutateAsync({ item, asDraft })
    if (result.ok) {
      setOutcome({
        kind: 'restored',
        label: businessItemLabel(intl, item),
        asDraft,
      })
      // Its row, and the button that had the focus, are gone.
      status.current?.focus()
      return
    }

    // It changed, or was restored, elsewhere, which the trash then shows.
    void list.refetch()
    setOutcome({
      kind: 'refused',
      message:
        result.problem.code === 'preconditionFailed'
          ? intl.formatMessage(
              {
                id: 'businessItems.trash.rowChanged',
                defaultMessage:
                  '{item} changed after the trash was loaded, so it wasn’t restored. Check it, then try again.',
              },
              { item: businessItemLabel(intl, item) },
            )
          : businessItemProblemMessage(intl, result.problem),
      restorableAsDraft:
        result.problem.code === 'restoreConflict' ? item : undefined,
    })
  }

  return (
    <Page width="wide">
      <BackToBusinessItemsLink />
      <PageHeading>{trashHeading(intl)}</PageHeading>
      <p>
        {intl.formatMessage({
          id: 'businessItems.trash.intro',
          defaultMessage:
            'Business items that you delete wait here. Restore one to bring it back as it was.',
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
              restored: outcome?.kind === 'restored' ? outcome : undefined,
            })}
          </p>
        }
        columns={columns}
        tableColumns={tableColumns}
        isTableShown={items !== undefined && items.length > 0}
      />
      {outcome?.kind === 'refused' ? (
        <p role="alert">{outcome.message}</p>
      ) : null}
      {outcome?.kind === 'refused' &&
      outcome.restorableAsDraft !== undefined ? (
        <RestoreAsDraftButton
          item={outcome.restorableAsDraft}
          isPending={restore.isPending}
          onRestore={(item) => {
            void bringBack(item, true)
          }}
        />
      ) : null}
      {items !== undefined && items.length > 0 ? (
        <TrashTable
          columns={columns}
          tableColumns={tableColumns}
          items={items}
          restoring={
            restore.isPending && !restore.variables.asDraft
              ? restore.variables.item.id
              : undefined
          }
          onRestore={(item) => {
            void bringBack(item, false)
          }}
          onOpen={(item) => {
            void navigate(businessItemAddress(item))
          }}
        />
      ) : items?.length === 0 ? (
        <p>
          {intl.formatMessage({
            id: 'businessItems.trash.empty',
            defaultMessage: 'The trash is empty.',
          })}
        </p>
      ) : null}
      {list.isError ? (
        <p role="alert">
          {intl.formatMessage({
            id: 'businessItems.trash.failed',
            defaultMessage:
              "We couldn't load the trash. Please try again in a moment.",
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

// When each was deleted, as the trash is listed, and, hidden, when each was added and
// last changed.
function trashColumns(intl: IntlShape): DataColumn<BusinessItem>[] {
  const columns = businessItemColumns(intl)
  return [
    columns.canonicalId,
    columns.name,
    columns.deletedAt,
    { ...columns.createdAt, isHiddenByDefault: true },
    { ...columns.updatedAt, isHiddenByDefault: true },
  ]
}

// The trash's columns, then a button in each row that restores its item, whose column
// can't be hidden or resized, and isn't in the menu of columns.
function TrashTable({
  columns,
  tableColumns,
  items,
  restoring,
  onRestore,
  onOpen,
}: {
  columns: DataColumn<BusinessItem>[]
  tableColumns: TableColumns
  items: BusinessItem[]
  /** The ID of the item that's being restored, if one is. */
  restoring: string | undefined
  onRestore: (item: BusinessItem) => void
  onOpen: (item: BusinessItem) => void
}) {
  const intl = useIntl()
  const restoreColumn: DataColumn<BusinessItem> = {
    id: 'actions',
    label: intl.formatMessage({
      id: 'businessItems.trash.actions',
      defaultMessage: 'Actions',
    }),
    isHideable: false,
    allowsResizing: false,
    minWidth: 130,
    cell: (item) => (
      <Button
        variant="outline"
        size="sm"
        isPending={restoring === item.id}
        // Each button says which item it restores, since a screen reader may reach it
        // without its row.
        aria-label={intl.formatMessage(
          {
            id: 'businessItems.trash.restoreItem',
            defaultMessage: 'Restore {item}',
          },
          { item: businessItemLabel(intl, item) },
        )}
        onPress={() => {
          onRestore(item)
        }}
      >
        <RestoreIcon />
        {intl.formatMessage(businessItemMessages.restore)}
      </Button>
    ),
  }

  return (
    <DataTable
      label={trashHeading(intl)}
      columns={[...columns, restoreColumn]}
      tableColumns={tableColumns}
      items={items}
      onOpen={onOpen}
    />
  )
}

// Since the alert above it says which item, and why, the button names the item too, so
// that it's clear which one it restores.
function RestoreAsDraftButton({
  item,
  isPending,
  onRestore,
}: {
  item: BusinessItem
  isPending: boolean
  onRestore: (item: BusinessItem) => void
}) {
  const intl = useIntl()
  return (
    <div>
      <Button
        isPending={isPending}
        onPress={() => {
          onRestore(item)
        }}
      >
        <RestoreIcon />
        {intl.formatMessage(
          {
            id: 'businessItems.trash.restoreItemAsDraft',
            defaultMessage: 'Restore {item} as a draft',
          },
          { item: businessItemLabel(intl, item) },
        )}
      </Button>
    </div>
  )
}

function trashHeading(intl: IntlShape): string {
  return intl.formatMessage(businessItemMessages.trashHeading)
}

function statusMessage(
  intl: IntlShape,
  {
    isLoading,
    count,
    hasMore,
    restored,
  }: {
    isLoading: boolean
    count: number | undefined
    hasMore: boolean
    /** What names the item that was just restored, if one was, and whether as a draft. */
    restored: { label: string; asDraft: boolean } | undefined
  },
): string {
  if (isLoading) {
    return intl.formatMessage({
      id: 'businessItems.trash.loading',
      defaultMessage: 'Loading the trash…',
    })
  }
  const shown =
    count === undefined
      ? ''
      : hasMore
        ? intl.formatMessage(businessItemCountMessages.countWithMore, { count })
        : intl.formatMessage(businessItemCountMessages.count, { count })
  if (restored === undefined) {
    return shown
  }
  return restored.asDraft
    ? intl.formatMessage(
        {
          id: 'businessItems.trash.restoredAsDraftStatus',
          defaultMessage: 'Restored {item} as a draft. {shown}',
        },
        { item: restored.label, shown },
      )
    : intl.formatMessage(
        {
          id: 'businessItems.trash.restoredStatus',
          defaultMessage: 'Restored {item}. {shown}',
        },
        { item: restored.label, shown },
      )
}
