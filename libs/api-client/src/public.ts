import createClient, { type ClientOptions } from 'openapi-fetch'
import type { paths } from './public.gen.ts'

/** The schemas of what the public operations take and return, such as `BusinessItem`. */
export type { components } from './public.gen.ts'

/** What each public operation takes, by its ID, such as `listBusinessItems`. */
export type { operations } from './public.gen.ts'

/**
 * A client of the API's public operations, typed from its committed `public` OpenAPI
 * document, so that a change to the API's contract fails typechecking where a client
 * uses what changed.
 *
 * @example
 * const api = createPublicApiClient({ baseUrl: '/api' })
 * const { data } = await api.GET('/business-items/{id}', {
 *   params: { path: { id } },
 * })
 */
export function createPublicApiClient(options: ClientOptions) {
  return createClient<paths>(options)
}
