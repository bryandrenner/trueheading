import { Button } from '@bryandrenner/ui/components/button'
import { useQuery } from '@tanstack/react-query'
import { Outlet, useLocation } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useIntl } from 'react-intl'
import { JoinGate } from './join-gate.tsx'
import { useLeavePage } from './leave-page.ts'
import { SignedInUserContext } from './signed-in-user.ts'
import { signInUrl, userQuery } from './user-query.ts'

/**
 * Around every route that needs sign-in. It asks the BFF who's signed in, and sends a
 * signed-out browser to sign in, then back to the same route. A signed-in user who hasn't
 * joined, or has a newer version of the terms to accept, gets the join step first. The BFF serves the same
 * page for every route, so it's the SPA's router that knows which need sign-in.
 */
export function SignedInLayout() {
  const intl = useIntl()
  const user = useQuery(userQuery)
  const leavePage = useLeavePage()
  const { href } = useLocation()
  const signedOut = user.data === null

  useEffect(() => {
    if (signedOut) {
      leavePage(signInUrl(href))
    }
  }, [signedOut, leavePage, href])

  if (user.data) {
    return (
      <SignedInUserContext value={user.data}>
        <JoinGate>
          <Outlet />
        </JoinGate>
      </SignedInUserContext>
    )
  }

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      {user.isError ? (
        <>
          <p role="alert">
            {intl.formatMessage({
              id: 'signedIn.userFailed',
              defaultMessage:
                "We couldn't check who's signed in. Please try again in a moment.",
            })}
          </p>
          <Button
            onPress={() => {
              void user.refetch()
            }}
          >
            {intl.formatMessage({
              id: 'signedIn.retry',
              defaultMessage: 'Try again',
            })}
          </Button>
        </>
      ) : (
        <p role="status">
          {signedOut
            ? intl.formatMessage({
                id: 'signedIn.signingIn',
                defaultMessage: 'Taking you to sign in…',
              })
            : intl.formatMessage({
                id: 'signedIn.loading',
                defaultMessage: 'Loading…',
              })}
        </p>
      )}
    </main>
  )
}
