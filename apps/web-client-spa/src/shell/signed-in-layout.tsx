import { createToastQueue, Toaster } from '@workspace/ui/components/toast'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Outlet, useRouter } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { SignedInUserContext } from '../account/signed-in-user.ts'
import { userQuery } from '../account/user-query.ts'
import { JoinGate } from './join-gate.tsx'
import { SigningIn } from './signed-in-failure.tsx'
import { ToastsContext } from './toasts.ts'

/**
 * Around every route that needs sign-in, once its route has found who's signed in, whom
 * it gives the routes under it, through `useSignedInUser`. A user who hasn't joined, or
 * has a newer version of the terms to accept, gets the join step first. It shows the
 * toasts of every route under it, so that a toast outlives the page that added it.
 */
export function SignedInLayout() {
  const router = useRouter()
  const { data: user } = useSuspenseQuery(userQuery)
  const signedOut = user === null
  const [toasts] = useState(createToastQueue)

  // The session ended since the route loaded, such as while the window was in the
  // background, so the route's `beforeLoad` runs again, and sends the browser to sign in.
  useEffect(() => {
    if (signedOut) {
      void router.invalidate()
    }
  }, [signedOut, router])

  return signedOut ? (
    <SigningIn />
  ) : (
    <SignedInUserContext value={user}>
      <ToastsContext value={toasts}>
        <JoinGate>
          <Outlet />
        </JoinGate>
        <Toaster queue={toasts} />
      </ToastsContext>
    </SignedInUserContext>
  )
}
