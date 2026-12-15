import { Page } from '@workspace/ui/components/page'
import { useQueryClient } from '@tanstack/react-query'
import type { ErrorComponentProps } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import { SignedInUserContext } from '../account/signed-in-user.ts'
import { userQuery } from '../account/user-query.ts'
import { RouteFailure } from '../page-status.tsx'
import { WebClientShell } from './web-client-shell.tsx'

/** Keeps a route that needs sign-in from loading, while the browser leaves to sign in. */
export class SignedOutError extends Error {
  override name = 'SignedOutError'
}

/**
 * Stands in for every route that needs sign-in, when no one is signed in, or when who is,
 * or whether they've joined, can't be loaded. Someone who is signed in can still sign out.
 */
export function SignedInFailure({ error }: ErrorComponentProps) {
  const queryClient = useQueryClient()
  if (error instanceof SignedOutError) {
    return <SigningIn />
  }

  const user = queryClient.getQueryData(userQuery.queryKey)
  return user == null ? (
    <RouteFailure />
  ) : (
    <SignedInUserContext value={user}>
      <WebClientShell joining>
        <RouteFailure />
      </WebClientShell>
    </SignedInUserContext>
  )
}

/** What a signed-out browser shows until it has left. */
export function SigningIn() {
  const intl = useIntl()
  return (
    <Page>
      <p role="status">
        {intl.formatMessage({
          id: 'signedIn.signingIn',
          defaultMessage: 'Taking you to sign in…',
        })}
      </p>
    </Page>
  )
}
