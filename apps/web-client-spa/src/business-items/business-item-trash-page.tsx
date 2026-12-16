import { Button } from '@workspace/ui/components/button'
import { RestoreIcon } from '@workspace/ui/components/icons'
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
import { useRef, useState } from 'react'
import { type IntlShape, useIntl } from 'react-intl'
import { RouterLinkButton } from '../router-links.ts'
import type { BusinessItem } from './business-item.ts'
import { businessItemAddress } from './business-item-address.ts'
import { businessItemLabel } from './business-item-label.ts'
import { BackToBusinessItemsLink } from './business-item-back-links.tsx'
import {
  businessItemCountMessages,
  businessItemMessages,
} from './business-item-messages.ts'
import { useRestoreBusinessItem } from './business-item-mutations.ts'
import { businessItemProblemMessage } from './business-item-problem.ts'
import { businessItemQueries } from './business-item-queries.ts'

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
  const list = useInfiniteQuery(businessItemQueries.trash())
  const restore = useRestoreBusinessItem()
  const status = useRef<HTMLParagraphElement>(null)
  const [outcome, setOutcome] = useState<Outcome>()
  const items = list.data?.pages.flatMap((page) => page.items)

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
      {/* Always there, so that assistive technology announces each change to it. */}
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
          items={items}
          restoring={
            restore.isPending && !restore.variables.asDraft
              ? restore.variables.item.id
              : undefined
          }
          onRestore={(item) => {
            void bringBack(item, false)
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

function TrashTable({
  items,
  restoring,
  onRestore,
}: {
  items: BusinessItem[]
  /** The ID of the item that's being restored, if one is. */
  restoring: string | undefined
  onRestore: (item: BusinessItem) => void
}) {
  const intl = useIntl()
  const navigate = useNavigate()
  return (
    <Table aria-label={trashHeading(intl)}>
      <TableHeader>
        <TableHead id="canonicalId" isRowHeader>
          {intl.formatMessage(businessItemMessages.canonicalId)}
        </TableHead>
        <TableHead id="name">
          {intl.formatMessage(businessItemMessages.name)}
        </TableHead>
        <TableHead id="deletedAt">
          {intl.formatMessage({
            id: 'businessItems.trash.deletedAt',
            defaultMessage: 'Deleted',
          })}
        </TableHead>
        <TableHead id="actions">
          {intl.formatMessage({
            id: 'businessItems.trash.actions',
            defaultMessage: 'Actions',
          })}
        </TableHead>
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
                to="/business-items/~/trash/$id"
                params={{ id: item.id }}
                variant="link"
                className="h-auto px-0"
              >
                {businessItemLabel(intl, item)}
              </RouterLinkButton>
            </TableCell>
            <TableCell className="max-w-64 truncate">
              {item.name ?? intl.formatMessage(businessItemMessages.notSet)}
            </TableCell>
            <TableCell>
              {item.deletedAt === null
                ? null
                : intl.formatDate(item.deletedAt, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
            </TableCell>
            <TableCell>
              <Button
                variant="outline"
                size="sm"
                isPending={restoring === item.id}
                // Each button says which item it restores, since a screen reader may
                // reach it without its row.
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
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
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
