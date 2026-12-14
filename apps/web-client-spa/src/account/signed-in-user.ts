import { useSuspenseQuery } from '@tanstack/react-query'
import { type User, userQuery } from './user-query.ts'

/** Who's signed in, on a route under `_signed-in`, which needs sign-in. */
export function useSignedInUser(): User {
  const { data: user } = useSuspenseQuery(userQuery)
  if (user === null) {
    throw new Error('Only a route under `_signed-in` has a signed-in user.')
  }
  return user
}
