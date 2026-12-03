import { Button, LinkButton } from '@bryandrenner/ui/components/button'
import { RestoreIcon } from '@bryandrenner/ui/components/icons'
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
import { useRef, useState } from 'react'
import { type IntlShape, useIntl } from 'react-intl'
import type { BusinessItem } from '../business-item-form.ts'
import { useBusinessItemTrash } from '../business-item-trash.ts'
import { trashQuery } from '../business-items-query.ts'
import { problemMessage } from '../problem.ts'

// So that following it stays in the SPA, and its `to` is checked against the routes.
const RouterLinkButton = createLink(LinkButton)

/** What the page last said about restoring an item, if anything. */
type Outcome =
  | { kind: 'restored'; canonicalId: string }
  | { kind: 'refused'; message: string }

/**
 * The team's trash: the BusinessItems that its users deleted, with the latest first, and
 * when each was deleted, each of which a user restores as it was. Nothing purges the trash
 * yet, so it promises no date.
 */
export function TrashPage() {
  const intl = useIntl()
  const list = useInfiniteQuery(trashQuery())
  const { restore } = useBusinessItemTrash()
  const status = useRef<HTMLParagraphElement>(null)
  const [restoring, setRestoring] = useState<string>()
  const [outcome, setOutcome] = useState<Outcome>()
  const items = list.data?.pages.flatMap((page) => page.items)

  async function loadMore() {
    const { hasNextPage } = await list.fetchNextPage()
    if (!hasNextPage) {
      // The button goes once there's no more, and would take the focus with it.
      status.current?.focus()
    }
  }

  async function bringBack(item: BusinessItem) {
    setRestoring(item.id)
    const result = await restore(item)
    setRestoring(undefined)
    if (result.ok) {
      setOutcome({ kind: 'restored', canonicalId: item.canonicalId })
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
                  '{canonicalId} changed after the trash was loaded, so it wasn’t restored. Check it, then try again.',
              },
              { canonicalId: item.canonicalId },
            )
          : problemMessage(intl, result.problem),
    })
  }

  return (
    <main className="mx-auto flex max-w-5xl flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-medium">{trashHeading(intl)}</h1>
      <p>
        {intl.formatMessage({
          id: 'businessItems.trash.intro',
          defaultMessage:
            'Business items that you delete wait here. Restore one to bring it back as it was.',
        })}
      </p>
      <div className="flex flex-wrap gap-3">
        <RouterLinkButton to="/items" variant="outline">
          {intl.formatMessage({
            id: 'businessItems.list.heading',
            defaultMessage: 'Business items',
          })}
        </RouterLinkButton>
        <RouterLinkButton to="/" variant="outline">
          {intl.formatMessage({
            id: 'businessItems.item.home',
            defaultMessage: 'Home',
          })}
        </RouterLinkButton>
      </div>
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
          restored:
            outcome?.kind === 'restored' ? outcome.canonicalId : undefined,
        })}
      </p>
      {outcome?.kind === 'refused' ? (
        <p role="alert">{outcome.message}</p>
      ) : null}
      {items !== undefined && items.length > 0 ? (
        <TrashTable
          items={items}
          restoring={restoring}
          onRestore={(item) => {
            void bringBack(item)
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
          {intl.formatMessage({
            id: 'businessItems.list.retry',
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
            id: 'businessItems.list.loadMore',
            defaultMessage: 'Load more',
          })}
        </Button>
      ) : null}
    </main>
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
  return (
    <Table aria-label={trashHeading(intl)}>
      <TableHeader>
        <TableHead id="canonicalId" isRowHeader>
          {intl.formatMessage({
            id: 'businessItems.canonicalId.label',
            defaultMessage: 'Canonical ID',
          })}
        </TableHead>
        <TableHead id="name">
          {intl.formatMessage({
            id: 'businessItems.name.label',
            defaultMessage: 'Name',
          })}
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
              {item.name ??
                intl.formatMessage({
                  id: 'businessItems.item.notSet',
                  defaultMessage: 'Not set',
                })}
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
                    defaultMessage: 'Restore {canonicalId}',
                  },
                  { canonicalId: item.canonicalId },
                )}
                onPress={() => {
                  onRestore(item)
                }}
              >
                <RestoreIcon />
                {intl.formatMessage({
                  id: 'businessItems.trash.restore',
                  defaultMessage: 'Restore',
                })}
              </Button>
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  )
}

function trashHeading(intl: IntlShape): string {
  return intl.formatMessage({
    id: 'businessItems.trash.heading',
    defaultMessage: 'Trash',
  })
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
    /** The canonical ID of the item that was just restored, if one was. */
    restored: string | undefined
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
  return restored === undefined
    ? shown
    : intl.formatMessage(
        {
          id: 'businessItems.trash.restoredStatus',
          defaultMessage: 'Restored {canonicalId}. {shown}',
        },
        { canonicalId: restored, shown },
      )
}
