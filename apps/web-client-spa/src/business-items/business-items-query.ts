import { getLocalTimeZone } from '@internationalized/date'
import { infiniteQueryOptions, keepPreviousData } from '@tanstack/react-query'
import { publicApi } from '../api/public-api.ts'
import {
  type BusinessItemListSearch,
  toListQuery,
} from './business-item-list.ts'

/**
 * The team's BusinessItems that the search matches, in its order, a page at a time, each
 * from the cursor that the one before it ended with. Until another search's first page
 * arrives, it keeps the items of the one before, so that the page doesn't jump.
 */
export function businessItemsQuery(search: BusinessItemListSearch) {
  const query = toListQuery(search, getLocalTimeZone())
  return infiniteQueryOptions({
    queryKey: ['businessItems', 'list', query],
    queryFn: async ({ pageParam, signal }) => {
      const { data, response } = await publicApi.GET('/business-items', {
        params: {
          query: {
            ...query,
            ...(pageParam === null ? {} : { cursor: pageParam }),
          },
        },
        signal,
      })
      if (data === undefined) {
        throw new Error(`The API answered ${String(response.status)}.`)
      }
      return data
    },
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    placeholderData: keepPreviousData,
  })
}

/**
 * The team's trash, with the latest deleted first, a page at a time. Its key is under the
 * list's, so that what changes the list changes it too.
 */
export function trashQuery() {
  const query = { trashed: true, sort: '-deletedAt' }
  return infiniteQueryOptions({
    queryKey: ['businessItems', 'list', query],
    queryFn: async ({ pageParam, signal }) => {
      const { data, response } = await publicApi.GET('/business-items', {
        params: {
          query: {
            ...query,
            ...(pageParam === null ? {} : { cursor: pageParam }),
          },
        },
        signal,
      })
      if (data === undefined) {
        throw new Error(`The API answered ${String(response.status)}.`)
      }
      return data
    },
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  })
}
