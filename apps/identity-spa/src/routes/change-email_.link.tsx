import { createFileRoute } from '@tanstack/react-router'
import { newEmailForLink } from '../email-change-api.ts'
import { ChangeEmailLinkPage } from '../pages/change-email-link-page.tsx'

// Where the email change email's link opens, at `/change-email/link`, with its token in
// the fragment, which the browser never sends, through `IdentityUiPaths.ChangeEmailLink`. The `_`
// keeps it out of `/change-email`'s route.
export const Route = createFileRoute('/change-email_/link')({
  loader: async ({ location }) => {
    const token = location.hash
    return {
      token,
      newEmail:
        token === ''
          ? ({
              ok: false,
              problem: { status: 0, code: 'emailChangeExpired' },
            } as const)
          : await newEmailForLink(token),
    }
  },
  component: ChangeEmailLinkRoute,
})

function ChangeEmailLinkRoute() {
  const { token, newEmail } = Route.useLoaderData()

  return <ChangeEmailLinkPage token={token} newEmail={newEmail} />
}
