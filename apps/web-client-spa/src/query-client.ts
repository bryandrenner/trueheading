import { type DefaultOptions, QueryClient } from '@tanstack/react-query'

/**
 * The web client's cache of what the API and the BFF answer.
 *
 * @param queries What a component test sets differently for every query.
 */
export function createQueryClient(queries: DefaultOptions['queries'] = {}) {
  return new QueryClient({
    defaultOptions: {
      queries,
      // By default, a write made while the browser is offline waits, and is sent once
      // it's online again, perhaps long after the user gave up on it. This way it fails
      // at once, so that the user is told, and decides.
      mutations: { networkMode: 'always' },
    },
  })
}
