import { Button } from '@bryandrenner/ui/components/button'
import { Page } from '@bryandrenner/ui/components/page'
import { createToastQueue, Toaster } from '@bryandrenner/ui/components/toast'
import { useQuery } from '@tanstack/react-query'
import { Outlet, useLocation } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import { SignedInUserContext } from '../account/signed-in-user.ts'
import { signInUrl, userQuery } from '../account/user-query.ts'
import { useLeavePage } from '../leave-page.ts'
import { JoinGate } from './join-gate.tsx'
import { ToastsContext } from './toasts.ts'

/**
 * Around every route that needs sign-in. It asks the BFF who's signed in, and sends a
 * signed-out browser to sign in, then back to the same route. A signed-in user who hasn't
 * joined, or has a newer version of the terms to accept, gets the join step first. The BFF serves the same
 * page for every route, so it's the SPA's router that knows which need sign-in. It shows
 * the toasts of every route under it, so that a toast outlives the page that added it.
 */
export function SignedInLayout() {
  const intl = useIntl()
  const user = useQuery(userQuery)
  const leavePage = useLeavePage()
  const { href } = useLocation()
  const signedOut = user.data === null
  const [toasts] = useState(createToastQueue)

  useEffect(() => {
    if (signedOut) {
      leavePage(signInUrl(href))
    }
  }, [signedOut, leavePage, href])

  if (user.data) {
    return (
      <SignedInUserContext value={user.data}>
        <ToastsContext value={toasts}>
          <JoinGate>
            <Outlet />
          </JoinGate>
          <Toaster queue={toasts} />
        </ToastsContext>
      </SignedInUserContext>
    )
  }

  return (
    <Page>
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
    </Page>
  )
}
