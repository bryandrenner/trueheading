import { withAntiforgery } from './antiforgery.ts'

/**
 * Sends the API clients' requests to the BFF, with its antiforgery token on each that
 * changes state. The clients share it, so that they share one token.
 */
// `fetch` is looked up on each call, rather than once here, so that a component test can
// stub it.
export const apiFetch = withAntiforgery((input) => fetch(input))
