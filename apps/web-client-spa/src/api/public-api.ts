import { createPublicApiClient } from '@bryandrenner/api-client/public'
import { apiFetch } from './api-fetch.ts'

/**
 * The API's public operations, which the BFF forwards from under `/api`, as it does the
 * internal ones. Each call that changes state carries the BFF's antiforgery token.
 */
export const publicApi = createPublicApiClient({
  baseUrl: '/api',
  fetch: apiFetch,
})
