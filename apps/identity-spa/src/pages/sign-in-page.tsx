import { Button } from '@bryandrenner/ui/components/button'
import { TextField } from '@bryandrenner/ui/components/text-field'
import { useState } from 'react'
import { Form } from 'react-aria-components'
import { useIntl } from 'react-intl'
import { useLeavePage } from '../leave-page.ts'
import { ProblemAlert } from '../problem-alert.tsx'
import { problemMessage } from '../problem-message.ts'
import type { Problem } from '../json-api.ts'
import { redeemCode, requestSignInEmail } from '../sign-in-api.ts'

/**
 * Where the identity host sends a signed-out visitor: one form for signing up and
 * signing in, which answers the same whether or not the email is known. Once the email
 * is sent, it asks for the code, which signs in only this browser.
 *
 * @param returnUrl Where to go once signed in, such as a client's authorization
 * request, from the page's `ReturnUrl`.
 */
export function SignInPage({ returnUrl }: { returnUrl: string | undefined }) {
  const [email, setEmail] = useState('')
  const [isEmailSent, setEmailSent] = useState(false)

  return isEmailSent ? (
    <CodeStep
      email={email}
      returnUrl={returnUrl}
      onDifferentEmail={() => {
        setEmailSent(false)
      }}
    />
  ) : (
    <EmailStep
      defaultEmail={email}
      returnUrl={returnUrl}
      onSent={(sentTo) => {
        setEmail(sentTo)
        setEmailSent(true)
      }}
    />
  )
}

function EmailStep({
  defaultEmail,
  returnUrl,
  onSent,
}: {
  defaultEmail: string
  returnUrl: string | undefined
  onSent: (email: string) => void
}) {
  const intl = useIntl()
  const [isPending, setPending] = useState(false)
  const [problem, setProblem] = useState<Problem>()

  async function submit(form: HTMLFormElement) {
    const email = formValue(form, 'email').trim()
    setPending(true)
    const result = await requestSignInEmail(email, returnUrl)
    setPending(false)
    if (result.ok) {
      onSent(email)
    } else {
      setProblem(result.problem)
    }
  }

  const fieldErrors =
    problem?.errors?.['email'] === undefined
      ? {}
      : {
          email: intl.formatMessage({
            id: 'signIn.email.invalid',
            defaultMessage: 'Enter an email address, such as you@example.com.',
          }),
        }

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-medium">
        {intl.formatMessage({
          id: 'signIn.heading',
          defaultMessage: 'Sign in to B2C Starter',
        })}
      </h1>
      <p>
        {intl.formatMessage({
          id: 'signIn.intro',
          defaultMessage:
            'Enter your email, and we’ll send you a link and a code to sign in. If you’re new, that’s all it takes to sign up.',
        })}
      </p>
      <Form
        className="flex w-full max-w-sm flex-col items-start gap-4"
        validationErrors={fieldErrors}
        onSubmit={(event) => {
          event.preventDefault()
          void submit(event.currentTarget)
        }}
      >
        <TextField
          name="email"
          type="email"
          autoComplete="email"
          isRequired
          defaultValue={defaultEmail}
          label={intl.formatMessage({
            id: 'signIn.email.label',
            defaultMessage: 'Email',
          })}
        />
        <ProblemAlert
          problem={problem?.errors === undefined ? problem : undefined}
        />
        <Button type="submit" isPending={isPending}>
          {intl.formatMessage({
            id: 'signIn.continue',
            defaultMessage: 'Continue',
          })}
        </Button>
      </Form>
    </main>
  )
}

function CodeStep({
  email,
  returnUrl,
  onDifferentEmail,
}: {
  email: string
  returnUrl: string | undefined
  onDifferentEmail: () => void
}) {
  const intl = useIntl()
  const leavePage = useLeavePage()
  const [isPending, setPending] = useState(false)
  const [problem, setProblem] = useState<Problem>()
  const [isSentAgain, setSentAgain] = useState(false)

  async function submit(form: HTMLFormElement) {
    const code = formValue(form, 'code')
    setPending(true)
    const result = await redeemCode(code)
    if (result.ok) {
      leavePage(result.value.returnUrl)
      return
    }
    setPending(false)
    setSentAgain(false)
    setProblem(result.problem)
  }

  async function sendAgain() {
    const result = await requestSignInEmail(email, returnUrl)
    setProblem(result.ok ? undefined : result.problem)
    setSentAgain(result.ok)
  }

  // A wrong code, or one that isn't six digits, belongs to the field. What can't be
  // fixed by typing another code goes in an alert.
  const isAboutTheField =
    problem?.code === 'wrongCode' || problem?.errors !== undefined
  const fieldErrors: Record<string, string> =
    problem === undefined || !isAboutTheField
      ? {}
      : {
          code:
            problem.code === 'wrongCode'
              ? problemMessage(intl, problem)
              : intl.formatMessage({
                  id: 'signIn.code.invalid',
                  defaultMessage: 'Enter the 6-digit code from the email.',
                }),
        }

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      {/* Focused as it appears, in place of the form that was submitted, so that
          assistive technology reads from here, rather than from the page's start. */}
      <h1
        ref={focusOnMount}
        tabIndex={-1}
        className="text-2xl font-medium outline-none"
      >
        {intl.formatMessage({
          id: 'signIn.checkEmail.heading',
          defaultMessage: 'Check your email',
        })}
      </h1>
      <p>
        {intl.formatMessage(
          {
            id: 'signIn.checkEmail.sentTo',
            defaultMessage:
              'We sent a link and a code to <strong>{email}</strong>. Open the link in any browser, or enter the code here.',
          },
          { email, strong: (chunks) => <strong>{chunks}</strong> },
        )}
      </p>
      <Form
        className="flex w-full max-w-sm flex-col items-start gap-4"
        validationErrors={fieldErrors}
        onSubmit={(event) => {
          event.preventDefault()
          void submit(event.currentTarget)
        }}
      >
        <TextField
          name="code"
          autoComplete="one-time-code"
          inputMode="numeric"
          isRequired
          label={intl.formatMessage({
            id: 'signIn.code.label',
            defaultMessage: 'Code',
          })}
        />
        <ProblemAlert problem={isAboutTheField ? undefined : problem} />
        <p role="status" className="text-sm">
          {isSentAgain
            ? intl.formatMessage({
                id: 'signIn.sentAgain',
                defaultMessage:
                  'We sent a new email. Its link and code replace the last one’s.',
              })
            : null}
        </p>
        <Button type="submit" isPending={isPending}>
          {intl.formatMessage({
            id: 'signIn.code.submit',
            defaultMessage: 'Sign in',
          })}
        </Button>
      </Form>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onPress={() => void sendAgain()}>
          {intl.formatMessage({
            id: 'signIn.sendAgain',
            defaultMessage: 'Send a new email',
          })}
        </Button>
        <Button variant="ghost" onPress={onDifferentEmail}>
          {intl.formatMessage({
            id: 'signIn.differentEmail',
            defaultMessage: 'Use a different email',
          })}
        </Button>
      </div>
    </main>
  )
}

// A text field's value, as a form submits it.
function formValue(form: HTMLFormElement, name: string): string {
  const value = new FormData(form).get(name)
  return typeof value === 'string' ? value : ''
}

// Outside the component, so that its identity never changes, and React calls it only as
// the element mounts, rather than on each render, which would take focus from the field.
function focusOnMount(element: HTMLElement | null) {
  element?.focus()
}
