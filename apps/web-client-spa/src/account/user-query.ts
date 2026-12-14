import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { meQuery } from './me-query.ts'

/** Who's signed in, as the BFF knows from its session, never from a token. */
export interface User {
  email: string
  /** Where to send the browser to sign out, which names the session. */
  signOutUrl: string
}

/**
 * Where the BFF signs the browser in, through the identity host, then sends it back.
 *
 * @param returnUrl Where to come back to, such as the route that needed sign-in.
 */
export function signInUrl(returnUrl: string): string {
  return `/bff/sign-in?${new URLSearchParams({ returnUrl }).toString()}`
}

/** Who's signed in, or `null` when no one is. */
export const userQuery = queryOptions({
  queryKey: ['user'],
  queryFn: async ({ signal }): Promise<User | null> => {
    const response = await fetch('/bff/user', { signal })
    if (response.status === 401) {
      return null
    }
    if (!response.ok) {
      throw new Error(`The BFF answered ${String(response.status)}.`)
    }
    return (await response.json()) as User
  },
})

/**
 * Asks the BFF who's signed in again each time the API's `me` loads. Only a call to the
 * API refreshes the session's tokens, and with them its email, so that a change of email
 * made in another browser shows here once a call has refreshed them.
 */
export function useUserReloadedAfterMe() {
  const queryClient = useQueryClient()
  const { dataUpdatedAt } = useQuery(meQuery)

  useEffect(() => {
    if (dataUpdatedAt > 0) {
      void queryClient.invalidateQueries({ queryKey: userQuery.queryKey })
    }
  }, [dataUpdatedAt, queryClient])
}
