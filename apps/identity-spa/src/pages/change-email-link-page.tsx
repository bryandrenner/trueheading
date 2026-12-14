import { Button } from '@bryandrenner/ui/components/button'
import { Page, PageHeading } from '@bryandrenner/ui/components/page'
import { useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import { changeEmailMessages } from '../change-email-messages.ts'
import { redeemEmailChangeLink } from '../email-change-api.ts'
import type { Problem, Result } from '../json-api.ts'
import { useLeavePage } from '../leave-page.ts'
import { ProblemAlert } from '../problem-alert.tsx'
import { problemMessage } from '../problem-message.ts'
import { PRODUCT_NAME } from '../product.ts'

/**
 * Where the email change email's link opens, in any browser. It asks its owner to
 * confirm, rather than changing the email as it loads, so that an email scanner that
 * opens the link first, such as Microsoft Defender's Safe Links, doesn't use it up.
 * Confirming in the browser that asked goes back to the client's request, as the code
 * does. Confirming in another browser only changes the email, and says so, since the
 * browser that asked goes on itself.
 *
 * @param token The link's token, from the URL's fragment.
 * @param newEmail Which address the link changes the email to, or why it doesn't work.
 */
export function ChangeEmailLinkPage({
  token,
  newEmail,
}: {
  token: string
  newEmail: Result<string>
}) {
  const intl = useIntl()
  const [changedTo, setChangedTo] = useState<string>()

  // `index.html`'s title is the sign-in page's.
  useEffect(() => {
    document.title = intl.formatMessage(changeEmailMessages.title, {
      productName: PRODUCT_NAME,
    })
  }, [intl])

  if (!newEmail.ok) {
    return <Expired problem={newEmail.problem} />
  }

  return changedTo === undefined ? (
    <Confirm token={token} email={newEmail.value} onChanged={setChangedTo} />
  ) : (
    <ChangedHere email={changedTo} />
  )
}

function Confirm({
  token,
  email,
  onChanged,
}: {
  token: string
  email: string
  onChanged: (email: string) => void
}) {
  const intl = useIntl()
  const leavePage = useLeavePage()
  const [isPending, setPending] = useState(false)
  const [problem, setProblem] = useState<Problem>()

  async function change() {
    setPending(true)
    const result = await redeemEmailChangeLink(token)
    if (result.ok && result.value.returnUrl !== null) {
      leavePage(result.value.returnUrl)
      return
    }
    setPending(false)
    if (result.ok) {
      onChanged(result.value.email)
    } else {
      setProblem(result.problem)
    }
  }

  return (
    <Page>
      <PageHeading>
        {intl.formatMessage(changeEmailMessages.heading)}
      </PageHeading>
      <p>
        {intl.formatMessage(
          {
            id: 'changeEmailLink.intro',
            defaultMessage:
              'Confirm that you want to change your {productName} email to <strong>{email}</strong>.',
          },
          {
            productName: PRODUCT_NAME,
            email,
            strong: (chunks) => <strong>{chunks}</strong>,
          },
        )}
      </p>
      <ProblemAlert problem={problem} />
      <Button isPending={isPending} onPress={() => void change()}>
        {intl.formatMessage(
          {
            id: 'changeEmailLink.confirm',
            defaultMessage: 'Change email to {email}',
          },
          { email },
        )}
      </Button>
    </Page>
  )
}

// In a browser other than the one that asked, which goes on to the client's request.
function ChangedHere({ email }: { email: string }) {
  const intl = useIntl()

  return (
    <Page>
      {/* Focused as it appears, in place of the button that was pressed, so that
          assistive technology reads from here. */}
      <PageHeading ref={focusOnMount} tabIndex={-1} className="outline-none">
        {intl.formatMessage(changeEmailMessages.changed)}
      </PageHeading>
      <p>
        {intl.formatMessage(
          {
            id: 'changeEmailLink.changed.elsewhere',
            defaultMessage:
              'Your email is now <strong>{email}</strong>. The browser where you asked to change it carries on from here, and you can close this tab.',
          },
          { email, strong: (chunks) => <strong>{chunks}</strong> },
        )}
      </p>
    </Page>
  )
}

// The identity host doesn't know where the client's account settings are, so it says
// where to ask again, rather than linking there.
function Expired({ problem }: { problem: Problem }) {
  const intl = useIntl()

  return (
    <Page>
      <PageHeading>
        {intl.formatMessage({
          id: 'changeEmailLink.expired.heading',
          defaultMessage: 'This link doesn’t work',
        })}
      </PageHeading>
      <p>{problemMessage(intl, problem)}</p>
      <p>
        {intl.formatMessage({
          id: 'changeEmailLink.expired.askAgain',
          defaultMessage:
            'To ask for one, change your email again from your account settings.',
        })}
      </p>
    </Page>
  )
}

// Outside the component, so that its identity never changes, and React calls it only as
// the element mounts.
function focusOnMount(element: HTMLElement | null) {
  element?.focus()
}
