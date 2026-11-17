import { queryOptions } from '@tanstack/react-query'
import type { BusinessItem } from './business-item-form.ts'
import { publicApi } from './public-api.ts'

/**
 * The team's BusinessItem with the canonical ID, ignoring case, or `null` when it has
 * none. The API names an item by its ID, which never changes, so the web client finds
 * the item at `/items/{canonicalId}` through the list's canonical ID filter.
 */
export function businessItemQuery(canonicalId: string) {
  return queryOptions({
    queryKey: businessItemQueryKey(canonicalId),
    queryFn: async ({ signal }): Promise<BusinessItem | null> => {
      const { data, response } = await publicApi.GET('/business-items', {
        params: { query: { canonicalId } },
        signal,
      })
      if (data === undefined) {
        throw new Error(`The API answered ${String(response.status)}.`)
      }
      return data.items[0] ?? null
    },
  })
}

/** Where the query keeps the item, which ignores case, as the canonical ID does. */
export function businessItemQueryKey(canonicalId: string) {
  return ['businessItems', 'byCanonicalId', canonicalId.toLowerCase()] as const
}
