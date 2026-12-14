import { Button, LinkButton } from '@bryandrenner/ui/components/button'
import { Page, PageHeading } from '@bryandrenner/ui/components/page'
import { createLink } from '@tanstack/react-router'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { useLeavePage } from '../leave-page.ts'
import { ProblemAlert } from '../problem-alert.tsx'
import { problemMessage } from '../problem-message.ts'
import { PRODUCT_NAME } from '../product.ts'
import type { Problem, Result } from '../json-api.ts'
import { redeemLink } from '../sign-in-api.ts'

// So that following it stays in the SPA, and its `to` is checked against the routes.
const RouterLinkButton = createLink(LinkButton)

/**
 * Where the sign-in email's link opens. It asks its owner to confirm, rather than
 * signing in as it loads, so that an email scanner that opens the link first, such as
 * Microsoft Defender's Safe Links, doesn't use it up.
 *
 * @param token The link's token, from the URL's fragment.
 * @param email Which email the link is for, or why it doesn't work.
 */
export function SignInLinkPage({
  token,
  email,
}: {
  token: string
  email: Result<string>
}) {
  return email.ok ? (
    <Confirm token={token} email={email.value} />
  ) : (
    <Expired problem={email.problem} />
  )
}

function Confirm({ token, email }: { token: string; email: string }) {
  const intl = useIntl()
  const leavePage = useLeavePage()
  const [isPending, setPending] = useState(false)
  const [problem, setProblem] = useState<Problem>()

  async function signIn() {
    setPending(true)
    const result = await redeemLink(token)
    if (result.ok) {
      leavePage(result.value.returnUrl)
      return
    }
    setPending(false)
    setProblem(result.problem)
  }

  return (
    <Page>
      <PageHeading>
        {intl.formatMessage(
          {
            id: 'signInLink.heading',
            defaultMessage: 'Sign in to {productName}',
          },
          { productName: PRODUCT_NAME },
        )}
      </PageHeading>
      <p>
        {intl.formatMessage({
          id: 'signInLink.intro',
          defaultMessage: 'Confirm that you want to sign in, in this browser.',
        })}
      </p>
      <ProblemAlert problem={problem} />
      <Button isPending={isPending} onPress={() => void signIn()}>
        {intl.formatMessage(
          {
            id: 'signInLink.confirm',
            defaultMessage: 'Sign in as {email}',
          },
          { email },
        )}
      </Button>
    </Page>
  )
}

function Expired({ problem }: { problem: Problem }) {
  const intl = useIntl()

  return (
    <Page>
      <PageHeading>
        {intl.formatMessage({
          id: 'signInLink.expired.heading',
          defaultMessage: 'This link doesn’t work',
        })}
      </PageHeading>
      <p>{problemMessage(intl, problem)}</p>
      <RouterLinkButton to="/sign-in">
        {intl.formatMessage({
          id: 'signInLink.expired.askAgain',
          defaultMessage: 'Ask for a new email',
        })}
      </RouterLinkButton>
    </Page>
  )
}
