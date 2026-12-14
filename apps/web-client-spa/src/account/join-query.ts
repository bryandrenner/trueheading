import type { components } from '@bryandrenner/api-client/internal'
import { queryOptions } from '@tanstack/react-query'
import { internalApi } from '../api/internal-api.ts'

export type JoinStatus = components['schemas']['JoinStatus']

/**
 * What joining asks of the signed-in user, and what they've done of it. Until they've
 * joined, and accepted each document's current version, the API answers its product
 * operations with a `joinRequired` problem.
 */
export const joinQuery = queryOptions({
  queryKey: ['join'],
  queryFn: async ({ signal }) => {
    const { data, response } = await internalApi.GET('/internal/join', {
      signal,
    })
    if (data === undefined) {
      throw new Error(`The API answered ${String(response.status)}.`)
    }
    return data
  },
})

/** Whether the user may use the product, or must join, or accept a newer version, first. */
export function isJoinComplete(status: JoinStatus): boolean {
  return status.joined && status.terms.accepted && status.privacyPolicy.accepted
}
