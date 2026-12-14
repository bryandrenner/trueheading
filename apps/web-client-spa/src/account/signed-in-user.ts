import { createContext, use } from 'react'
import type { User } from './user-query.ts'

/** Who's signed in, which `SignedInLayout` provides to the routes under it. */
export const SignedInUserContext = createContext<User | null>(null)

/** Who's signed in, on a route under `_signed-in`, which needs sign-in. */
export function useSignedInUser(): User {
  const user = use(SignedInUserContext)
  if (user === null) {
    throw new Error('Only a route under `_signed-in` has a signed-in user.')
  }
  return user
}
