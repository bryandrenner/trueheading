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
import { RouterLinkButton } from '../router-links.ts'
import type { BusinessItem } from './business-item.ts'
import { BackToBusinessItemsLink } from './business-item-back-links.tsx'
import { businessItemAddress } from './business-item-address.ts'
import { businessItemLabel } from './business-item-label.ts'
import {
  businessItemCountMessages,
  businessItemMessages,
} from './business-item-messages.ts'
import { businessItemQueries } from './business-item-queries.ts'

/**
 * The team's drafts outside the trash, with the latest changed first, each of which opens
 * at its page, by its ID, since a finished item may have its canonical ID. The list of
 * business items has only finished ones.
 */
export function BusinessItemDraftsPage() {
  const intl = useIntl()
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
        })}
      </p>
      {items !== undefined && items.length > 0 ? (
        <DraftsTable items={items} />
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

function DraftsTable({ items }: { items: BusinessItem[] }) {
  const intl = useIntl()
  const navigate = useNavigate()
  return (
    <Table aria-label={draftsHeading(intl)}>
      <TableHeader>
        <TableHead id="canonicalId" isRowHeader>
          {intl.formatMessage(businessItemMessages.canonicalId)}
        </TableHead>
        <TableHead id="name">
          {intl.formatMessage(businessItemMessages.name)}
        </TableHead>
        <TableHead id="updatedAt">
          {intl.formatMessage(businessItemMessages.updated)}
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
                to="/business-items/~/drafts/$id"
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
              {intl.formatDate(item.updatedAt, {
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
