import { createInternalApiClient } from '@bryandrenner/api-client/internal'
import { withAntiforgery } from './antiforgery.ts'

// `fetch` is looked up on each call, rather than once here, so that a component test can
// stub it.
const send = withAntiforgery((input) => fetch(input))

/**
 * The API's internal operations, which the BFF forwards from under `/api`. Each call that
 * changes state carries the BFF's antiforgery token.
 */
export const internalApi = createInternalApiClient({
  baseUrl: '/api',
  fetch: send,
})
