import { queryOptions } from '@tanstack/react-query'
import { internalApi } from './internal-api.ts'

/** The API's placeholder greeting, which the authenticated landing view replaces. */
export const greetingQuery = queryOptions({
  queryKey: ['greeting'],
  queryFn: async ({ signal }) => {
    const { data, response } = await internalApi.GET('/internal/greeting', {
      signal,
    })
    if (data === undefined) {
      throw new Error(`The API answered ${String(response.status)}.`)
    }
    return data
  },
})
