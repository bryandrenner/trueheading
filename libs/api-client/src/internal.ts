import createClient, { type ClientOptions } from 'openapi-fetch'
import type { paths } from './internal.gen.ts'

/** The schemas of what the internal operations take and return, such as `JoinStatus`. */
export type { components } from './internal.gen.ts'

/**
 * A client of the API's internal operations, typed from its committed `internal`
 * OpenAPI document, so that a change to the API's contract fails typechecking where
 * a client uses what changed.
 *
 * @example
 * const api = createInternalApiClient({ baseUrl: '/api' })
 * const { data } = await api.GET('/internal/me')
 */
export function createInternalApiClient(options: ClientOptions) {
  return createClient<paths>(options)
}
