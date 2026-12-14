import { queryOptions } from '@tanstack/react-query'
import { internalApi } from '../api/internal-api.ts'

/**
 * Who's signed in, as the API sees them, from the access token that the BFF attaches to
 * the call.
 */
export const meQuery = queryOptions({
  queryKey: ['me'],
  queryFn: async ({ signal }) => {
    const { data, response } = await internalApi.GET('/internal/me', {
      signal,
    })
    if (data === undefined) {
      throw new Error(`The API answered ${String(response.status)}.`)
    }
    return data
  },
})
