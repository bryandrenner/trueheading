import { createFileRoute } from '@tanstack/react-router'
import { currentEmail } from '../email-change-api.ts'
import { isLocalUrl } from '../local-url.ts'
import { ChangeEmailPage } from '../pages/change-email-page.tsx'

// Where the identity host sends a signed-in browser whose client asked for the change,
// with the request to return to, through `EmailChangeEndpoints.PagePath`. Its name is
// ASP.NET Core's, as the sign-in page's is.
export const Route = createFileRoute('/change-email')({
  validateSearch: (search: Record<string, unknown>): { ReturnUrl?: string } =>
    typeof search['ReturnUrl'] === 'string'
      ? { ReturnUrl: search['ReturnUrl'] }
      : {},
  loader: () => currentEmail(),
  component: ChangeEmailRoute,
})

// The identity host's own page, for a browser with no client to return to, or asked to
// return elsewhere.
const SIGNED_IN_PATH = '/signed-in'

function ChangeEmailRoute() {
  const { ReturnUrl } = Route.useSearch()
  const current = Route.useLoaderData()
  const returnUrl =
    ReturnUrl !== undefined && isLocalUrl(ReturnUrl)
      ? ReturnUrl
      : SIGNED_IN_PATH

  return <ChangeEmailPage current={current} returnUrl={returnUrl} />
}
