import { getLocalTimeZone } from '@internationalized/date'
import {
  infiniteQueryOptions,
  keepPreviousData,
  type Query,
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

  /** What every list's key starts with, the trash's and the drafts' included. */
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

  /** The drafts outside the trash, with the latest changed first, a page at a time. */
  drafts: () => pagesOf({ draft: true, sort: '-updatedAt' }),

  /**
   * The finished BusinessItem outside the trash with the canonical ID, ignoring case, or
   * `null` when the team has none. The API names an item by its ID, which never changes,
   * so the web client finds the item at `/business-items/{canonicalId}` through the list's
   * canonical ID filter, which leaves out drafts and the trash.
   */
  byCanonicalId: (canonicalId: string) =>
    queryOptions({
      queryKey: [
        ...businessItemQueries.all(),
        'byCanonicalId',
        canonicalId.toLowerCase(),
      ] as const,
      queryFn: async ({ signal }): Promise<BusinessItem | null> => {
        const { items } = await dataOf(
          publicApi.GET('/business-items', {
            params: { query: { canonicalId } },
            signal,
          }),
        )
        return items[0] ?? null
      },
    }),

  /**
   * The BusinessItem with the ID, whether or not it's a draft, or in the trash, or `null`
   * when the team has none, as for a draft's page, at `/business-items/~/drafts/{id}`,
   * and a trashed item's, at `/business-items/~/trash/{id}`.
   */
  byId: (id: string) =>
    queryOptions({
      queryKey: [...businessItemQueries.all(), 'byId', id] as const,
      queryFn: async ({ signal }): Promise<BusinessItem | null> => {
        const call = publicApi.GET('/business-items/{id}', {
          params: { path: { id } },
          signal,
        })
        const { response } = await call
        // Also for an ID that isn't a UUID, which the API's route doesn't match.
        return response.status === 404 ? null : dataOf(call)
      },
    }),
}

/**
 * The `staleTime` of a loader that loads an item. It takes what's cached, as the other
 * loaders do, since the page refreshes it once it's shown, unless a write has invalidated
 * it, as trashing an item does its canonical ID's entry. `'static'` alone would take that
 * entry too, and the page would show an item that's no longer there.
 */
export function itemLoaderStaleTime(query: {
  state: Pick<Query['state'], 'isInvalidated'>
}): 0 | 'static' {
  return query.state.isInvalidated ? 0 : 'static'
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
