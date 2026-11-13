import { createFileRoute } from '@tanstack/react-router'
import { SignInLinkPage } from '../pages/sign-in-link-page.tsx'
import { emailForLink } from '../sign-in-api.ts'

// Where the sign-in email's link opens, at `/sign-in/link`, with its token in the
// fragment, which the browser never sends. The `_` keeps it out of `/sign-in`'s layout.
export const Route = createFileRoute('/sign-in_/link')({
  loader: async ({ location }) => {
    const token = location.hash
    return {
      token,
      email:
        token === ''
          ? ({
              ok: false,
              problem: { status: 0, code: 'signInExpired' },
            } as const)
          : await emailForLink(token),
    }
  },
  component: SignInLinkRoute,
})

function SignInLinkRoute() {
  const { token, email } = Route.useLoaderData()

  return <SignInLinkPage token={token} email={email} />
}
