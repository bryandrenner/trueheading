import { createFileRoute } from '@tanstack/react-router'
import { SignInPage } from '../pages/sign-in-page.tsx'
import { returnUrlSearchSchema } from '../return-url-search.ts'

// Where the identity host sends a signed-out visitor, through
// `IdentityStoreExtensions.SignInPath`.
export const Route = createFileRoute('/sign-in')({
  validateSearch: returnUrlSearchSchema,
  component: SignInRoute,
})

function SignInRoute() {
  const { ReturnUrl } = Route.useSearch()

  return <SignInPage returnUrl={ReturnUrl} />
}
