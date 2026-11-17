import { queryOptions } from '@tanstack/react-query'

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
