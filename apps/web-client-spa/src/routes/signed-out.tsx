import { createFileRoute } from '@tanstack/react-router'
import { SignedOutPage } from '../pages/signed-out-page.tsx'

// Where the BFF sends the browser once it has signed out, or when signing in failed,
// through `UserSession.SignedOutPath`.
export const Route = createFileRoute('/signed-out')({
  validateSearch: (search: Record<string, unknown>): { signInFailed?: true } =>
    search['signInFailed'] === true || search['signInFailed'] === 'true'
      ? { signInFailed: true }
      : {},
  component: SignedOutRoute,
})

function SignedOutRoute() {
  const { signInFailed } = Route.useSearch()

  return <SignedOutPage signInFailed={signInFailed === true} />
}
