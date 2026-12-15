import {
  infiniteQueryOptions,
  type QueryClient,
  queryOptions,
} from '@tanstack/react-query'
import { dataOf } from '../api/data-of.ts'
import { publicApi } from '../api/public-api.ts'
import type { BusinessItem } from '../business-items/business-item.ts'
import { itemLoaderStaleTime } from '../business-items/business-item-queries.ts'
import type { Subitem } from './subitem.ts'

/**
 * Every query of the subitems of the team's BusinessItems, with its key, so that what
 * changes them, in subitem-mutations.ts, names the keys from here too.
 */
export const subitemQueries = {
  all: () => ['subitems'] as const,

  /** What the keys of one business item's subitems start with. */
  of: (businessItemId: string) =>
    [...subitemQueries.all(), businessItemId] as const,

  /** What the keys of every list of one business item's subitems start with. */
  lists: (businessItemId: string) =>
    [...subitemQueries.of(businessItemId), 'list'] as const,

  /**
   * The business item's finished subitems outside the trash, by month, a page at a time,
   * each from the cursor that the one before it ended with.
   */
  byMonth: (businessItemId: string) =>
    infiniteQueryOptions({
      queryKey: [...subitemQueries.lists(businessItemId), 'byMonth'] as const,
      queryFn: ({ pageParam, signal }) =>
        dataOf(
          publicApi.GET('/business-items/{businessItemId}/subitems', {
            params: {
              path: { businessItemId },
              query: pageParam === null ? {} : { cursor: pageParam },
            },
            signal,
          }),
        ),
      initialPageParam: null as string | null,
      getNextPageParam: (page) => page.nextCursor,
    }),

  /**
   * The business item's finished subitem outside the trash with the canonical ID,
   * ignoring case, or `null` when it has none, or isn't there. The API names a subitem
   * by its ID, which never changes, so the web client finds the subitem at
   * `…/subitems/{canonicalId}` through the list's canonical ID filter.
   */
  byCanonicalId: (businessItemId: string, canonicalId: string) =>
    queryOptions({
      queryKey: [
        ...subitemQueries.of(businessItemId),
        'byCanonicalId',
        canonicalId.toLowerCase(),
      ] as const,
      queryFn: async ({ signal }): Promise<Subitem | null> => {
        const call = publicApi.GET(
          '/business-items/{businessItemId}/subitems',
          {
            params: { path: { businessItemId }, query: { canonicalId } },
            signal,
          },
        )
        const { response } = await call
        // Its business item is gone, such as when it was deleted meanwhile.
        if (response.status === 404) {
          return null
        }
        const { items } = await dataOf(call)
        return items[0] ?? null
      },
    }),
}

/**
 * Loads the subitem with the canonical ID, for a route's `loader`, once its business item
 * has loaded, when there is one. The page decides whether the item is at its address.
 */
export async function loadSubitem(
  queryClient: QueryClient,
  businessItem: Promise<BusinessItem | null>,
  canonicalId: string,
): Promise<void> {
  const item = await businessItem
  if (item !== null) {
    await queryClient.query({
      ...subitemQueries.byCanonicalId(item.id, canonicalId),
      staleTime: itemLoaderStaleTime,
    })
  }
}
