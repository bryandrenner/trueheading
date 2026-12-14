import { createFileRoute } from '@tanstack/react-router'
import { isJoinComplete, joinQuery } from '../account/join-query.ts'
import { signInUrl, userQuery } from '../account/user-query.ts'
import { SignedInFailure, SignedOutError } from '../shell/signed-in-failure.tsx'
import { SignedInLayout } from '../shell/signed-in-layout.tsx'

// Every route under it, in a file named `_signed-in.*`, needs sign-in. The BFF serves the
// same page for every route, so it's this that sends a signed-out browser to sign in, then
// back to the same route. Nothing under it loads until it's done.
export const Route = createFileRoute('/_signed-in')({
  beforeLoad: async ({ context: { queryClient, leavePage }, location }) => {
    const user = await queryClient.query({ ...userQuery, staleTime: 'static' })
    if (user === null) {
      leavePage(signInUrl(location.href))
      throw new SignedOutError()
    }

    const joinStatus = await queryClient.query({
      ...joinQuery,
      staleTime: 'static',
    })
    return {
      /**
       * Whether the API answers the user's product operations yet. A loader that calls one
       * checks it first, since the join step stands in for its page until then.
       */
      hasJoined: isJoinComplete(joinStatus),
    }
  },
  component: SignedInLayout,
  errorComponent: SignedInFailure,
})
