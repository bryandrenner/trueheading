import { createInternalApiClient } from '@bryandrenner/api-client/internal'

/** The API's internal operations, which the BFF forwards from under `/api`. */
export const internalApi = createInternalApiClient({
  baseUrl: '/api',
  // Looked up on each call, rather than once here, so that a component test can stub it.
  fetch: (request) => fetch(request),
})
