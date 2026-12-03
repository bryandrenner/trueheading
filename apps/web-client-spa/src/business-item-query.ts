import { queryOptions } from '@tanstack/react-query'
import type { BusinessItem } from './business-item-form.ts'
import { publicApi } from './public-api.ts'

/**
 * The team's BusinessItem with the canonical ID, ignoring case, whether or not it's in
 * the trash, or `null` when it has none. The API names an item by its ID, which never
 * changes, so the web client finds the item at `/business-items/{canonicalId}` through the list's
 * canonical ID filter, and then, for one it doesn't find, the trash's.
 */
export function businessItemQuery(canonicalId: string) {
  return queryOptions({
    queryKey: businessItemQueryKey(canonicalId),
    queryFn: async ({ signal }): Promise<BusinessItem | null> =>
      (await find(canonicalId, false, signal)) ??
      (await find(canonicalId, true, signal)),
  })
}

/** Where the query keeps the item, which ignores case, as the canonical ID does. */
export function businessItemQueryKey(canonicalId: string) {
  return ['businessItems', 'byCanonicalId', canonicalId.toLowerCase()] as const
}

// The list leaves the trash out, unless it's asked for the trash alone.
async function find(
  canonicalId: string,
  trashed: boolean,
  signal: AbortSignal,
): Promise<BusinessItem | null> {
  const { data, response } = await publicApi.GET('/business-items', {
    params: { query: trashed ? { canonicalId, trashed } : { canonicalId } },
    signal,
  })
  if (data === undefined) {
    throw new Error(`The API answered ${String(response.status)}.`)
  }
  return data.items[0] ?? null
}
