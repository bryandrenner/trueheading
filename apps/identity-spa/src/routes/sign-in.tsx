import { createFileRoute } from '@tanstack/react-router'
import { SignInPage } from '../pages/sign-in-page.tsx'

// Where the identity host sends a signed-out visitor, with the request to return to,
// through `IdentityStoreExtensions.SignInPath`. Its name is ASP.NET Core's.
export const Route = createFileRoute('/sign-in')({
  validateSearch: (search: Record<string, unknown>): { ReturnUrl?: string } =>
    typeof search['ReturnUrl'] === 'string'
      ? { ReturnUrl: search['ReturnUrl'] }
      : {},
  component: SignInRoute,
})

function SignInRoute() {
  const { ReturnUrl } = Route.useSearch()

  return <SignInPage returnUrl={ReturnUrl} />
}
