import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { SignedOutPage } from '../pages/signed-out-page.tsx'

// Where the BFF sends the browser once it has signed out, or when signing in failed,
// through `UserSession.SignedOutPath`.
export const Route = createFileRoute('/signed-out')({
  validateSearch: z.object({
    signInFailed: z
      .literal([true, 'true'])
      .transform(() => true as const)
      .optional()
      .catch(undefined),
  }),
  component: SignedOutRoute,
})

function SignedOutRoute() {
  const { signInFailed } = Route.useSearch()

  return <SignedOutPage signInFailed={signInFailed === true} />
}
