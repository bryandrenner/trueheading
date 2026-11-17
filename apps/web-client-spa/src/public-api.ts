import { createPublicApiClient } from '@bryandrenner/api-client/public'
import { withAntiforgery } from './antiforgery.ts'

// `fetch` is looked up on each call, rather than once here, so that a component test can
// stub it.
const send = withAntiforgery((input) => fetch(input))

/**
 * The API's public operations, which the BFF forwards from under `/api`, as it does the
 * internal ones. Each call that changes state carries the BFF's antiforgery token.
 */
export const publicApi = createPublicApiClient({
  baseUrl: '/api',
  fetch: send,
})
