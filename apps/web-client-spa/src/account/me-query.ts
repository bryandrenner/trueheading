import { queryOptions } from '@tanstack/react-query'
import { dataOf } from '../api/data-of.ts'
import { internalApi } from '../api/internal-api.ts'

/**
 * Who's signed in, as the API sees them, from the access token that the BFF attaches to
 * the call.
 */
export const meQuery = queryOptions({
  queryKey: ['me'],
  queryFn: ({ signal }) => dataOf(internalApi.GET('/internal/me', { signal })),
})
