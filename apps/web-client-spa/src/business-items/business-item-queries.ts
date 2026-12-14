import { getLocalTimeZone } from '@internationalized/date'
import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
} from '@tanstack/react-query'
import { dataOf } from '../api/data-of.ts'
import { publicApi } from '../api/public-api.ts'
import type { BusinessItem } from './business-item.ts'
import {
  type BusinessItemListQuery,
  type BusinessItemListSearch,
  toListQuery,
} from './business-item-list.ts'

/**
 * Every query of the team's BusinessItems, with its key, so that what changes them, in
 * business-item-mutations.ts, names the keys from here too.
 */
export const businessItemQueries = {
  all: () => ['businessItems'] as const,

  /** What every list's key starts with, the trash's included. */
  lists: () => [...businessItemQueries.all(), 'list'] as const,

  /**
   * The BusinessItems that the search matches, in its order, a page at a time. Until
   * another search's first page arrives, it keeps the items of the one before, so that
   * the page doesn't jump.
   */
  list: (search: BusinessItemListSearch) =>
    infiniteQueryOptions({
      ...pagesOf(toListQuery(search, getLocalTimeZone())),
      placeholderData: keepPreviousData,
    }),

  /** The trash, with the latest deleted first, a page at a time. */
  trash: () => pagesOf({ trashed: true, sort: '-deletedAt' }),

  /**
   * The BusinessItem with the canonical ID, ignoring case, whether or not it's in the
   * trash, or `null` when the team has none. The API names an item by its ID, which never
   * changes, so the web client finds the item at `/business-items/{canonicalId}` through
   * the list's canonical ID filter, and then, for one it doesn't find, the trash's.
   */
  byCanonicalId: (canonicalId: string) =>
    queryOptions({
      queryKey: [
        ...businessItemQueries.all(),
        'byCanonicalId',
        canonicalId.toLowerCase(),
      ] as const,
      queryFn: async ({ signal }): Promise<BusinessItem | null> =>
        (await find({ canonicalId }, signal)) ??
        // The list leaves the trash out, unless it's asked for the trash alone.
        (await find({ canonicalId, trashed: true }, signal)),
    }),
}

// A list's pages, each from the cursor that the one before it ended with.
function pagesOf(query: BusinessItemListQuery) {
  return infiniteQueryOptions({
    queryKey: [...businessItemQueries.lists(), query] as const,
    queryFn: ({ pageParam, signal }) =>
      dataOf(
        publicApi.GET('/business-items', {
          params: {
            query: {
              ...query,
              ...(pageParam === null ? {} : { cursor: pageParam }),
            },
          },
          signal,
        }),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  })
}

async function find(
  query: BusinessItemListQuery,
  signal: AbortSignal,
): Promise<BusinessItem | null> {
  const { items } = await dataOf(
    publicApi.GET('/business-items', { params: { query }, signal }),
  )
  return items[0] ?? null
}
