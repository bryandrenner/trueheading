import { createContext, use } from 'react'
import type { User } from './user-query.ts'

/**
 * Who's signed in, as `SignedInLayout` last rendered with them, for the routes under
 * `_signed-in`, or `null` outside them.
 *
 * Read from here, rather than from `userQuery`, since TanStack Query updates a query's
 * result before it tells React. A component under the layout that renders for another
 * reason in between, such as `me` reloading, would otherwise see that the session has
 * ended before the layout does, and stops showing it.
 */
export const SignedInUserContext = createContext<User | null>(null)

/** Who's signed in, on a route under `_signed-in`, which needs sign-in. */
export function useSignedInUser(): User {
  const user = use(SignedInUserContext)
  if (user === null) {
    throw new Error('Only a route under `_signed-in` has a signed-in user.')
  }
  return user
}
