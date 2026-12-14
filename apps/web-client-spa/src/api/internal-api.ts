import { createInternalApiClient } from '@bryandrenner/api-client/internal'
import { apiFetch } from './api-fetch.ts'

/**
 * The API's internal operations, which the BFF forwards from under `/api`. Each call that
 * changes state carries the BFF's antiforgery token.
 */
export const internalApi = createInternalApiClient({
  baseUrl: '/api',
  fetch: apiFetch,
})
