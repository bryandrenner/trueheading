import { Button } from '@bryandrenner/ui/components/button'
import { TextField } from '@bryandrenner/ui/components/text-field'
import { useEffect, useState } from 'react'
import { Form } from 'react-aria-components'
import { useIntl } from 'react-intl'
import {
  checkEmailChange,
  redeemEmailChangeCode,
  requestEmailChangeEmail,
} from '../email-change-api.ts'
import type { Problem, Result } from '../json-api.ts'
import { useLeavePage } from '../leave-page.ts'
import { ProblemAlert } from '../problem-alert.tsx'
import { problemMessage } from '../problem-message.ts'

/** How often the code step checks whether the email's link was opened instead. */
const STATUS_CHECK_INTERVAL_MS = 3000

/**
 * Where the identity host sends a signed-in browser whose client asked to change the
 * email. It names the current email, and asks for the new one, then for the code sent
 * there, which changes it only in this browser. While it waits for the code, it checks
 * whether the email's link was opened instead, in another browser or tab. Leaving,
 * whether the email changed or not, goes back to the client's request, which then
 * completes, once, in whichever tab goes on first.
 *
 * @param current The signed-in identity's email, or why it can't be read, such as the
 * identity host's sign-in having ended.
 * @param returnUrl Where to go next, such as a client's authorization request, from the
 * page's `ReturnUrl`, once it's known to be local.
 */
export function ChangeEmailPage({
  current,
  returnUrl,
}: {
  current: Result<string>
  returnUrl: string
}) {
  const intl = useIntl()
  const [email, setEmail] = useState('')
  const [isEmailSent, setEmailSent] = useState(false)

  // `index.html`'s title is the sign-in page's.
  useEffect(() => {
    document.title = intl.formatMessage({
      id: 'changeEmail.title',
      defaultMessage: 'Change your email · B2C Starter',
    })
  }, [intl])

  if (!current.ok) {
    return <CantChange problem={current.problem} returnUrl={returnUrl} />
  }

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
      currentEmail={current.value}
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
  currentEmail,
  defaultEmail,
  returnUrl,
  onSent,
}: {
  currentEmail: string
  defaultEmail: string
  returnUrl: string
  onSent: (email: string) => void
}) {
  const intl = useIntl()
  const leavePage = useLeavePage()
  const [isPending, setPending] = useState(false)
  const [problem, setProblem] = useState<Problem>()

  async function submit(form: HTMLFormElement) {
    const email = formValue(form, 'email').trim()
    setPending(true)
    const result = await requestEmailChangeEmail(email, returnUrl)
    setPending(false)
    if (result.ok) {
      onSent(email)
    } else {
      setProblem(result.problem)
    }
  }

  // An address that isn't one, or is the current one, belongs to the field.
  const isAboutTheField =
    problem?.errors?.['email'] !== undefined || problem?.code === 'currentEmail'
  const fieldErrors: Record<string, string> =
    problem === undefined || !isAboutTheField
      ? {}
      : {
          email:
            problem.code === 'currentEmail'
              ? problemMessage(intl, problem)
              : intl.formatMessage({
                  id: 'changeEmail.email.invalid',
                  defaultMessage:
                    'Enter an email address, such as you@example.com.',
                }),
        }

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-medium">
        {intl.formatMessage({
          id: 'changeEmail.heading',
          defaultMessage: 'Change your email',
        })}
      </h1>
      <p>
        {intl.formatMessage(
          {
            id: 'changeEmail.intro',
            defaultMessage:
              'Your email is <strong>{email}</strong>. Enter the new one, and we’ll send it a code, to prove it’s yours.',
          },
          {
            email: currentEmail,
            strong: (chunks) => <strong>{chunks}</strong>,
          },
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
          name="email"
          type="email"
          autoComplete="email"
          isRequired
          defaultValue={defaultEmail}
          label={intl.formatMessage({
            id: 'changeEmail.email.label',
            defaultMessage: 'New email',
          })}
        />
        <ProblemAlert problem={isAboutTheField ? undefined : problem} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" isPending={isPending}>
            {intl.formatMessage({
              id: 'changeEmail.continue',
              defaultMessage: 'Continue',
            })}
          </Button>
          <CancelButton returnUrl={returnUrl} onCancel={leavePage} />
        </div>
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
  returnUrl: string
  onDifferentEmail: () => void
}) {
  const intl = useIntl()
  const leavePage = useLeavePage()
  const [isPending, setPending] = useState(false)
  const [problem, setProblem] = useState<Problem>()
  const [isSentAgain, setSentAgain] = useState(false)
  const [isLeaving, setLeaving] = useState(false)
  const [continuedElsewhereAs, setContinuedElsewhereAs] = useState<string>()

  useEffect(() => {
    if (isLeaving) {
      return
    }

    let isStopped = false
    let timeout: ReturnType<typeof setTimeout> | undefined
    const scheduleCheck = () => {
      timeout = setTimeout(() => void check(), STATUS_CHECK_INTERVAL_MS)
    }

    // A check that changes nothing schedules the next. Any other problem, such as the
    // change having expired, stops them, and the code says so if it's entered.
    async function check() {
      const result = await checkEmailChange()
      if (isStopped) {
        return
      }
      if (!result.ok) {
        if (result.problem.code === 'emailTaken') {
          setProblem(result.problem)
        } else if (result.problem.code === 'networkError') {
          scheduleCheck()
        }
        return
      }

      switch (result.value.status) {
        case 'pending':
          scheduleCheck()
          return
        case 'changed':
          setLeaving(true)
          leavePage(result.value.returnUrl)
          return
        case 'continuedElsewhere':
          setContinuedElsewhereAs(result.value.email)
          return
      }
    }

    scheduleCheck()
    return () => {
      isStopped = true
      clearTimeout(timeout)
    }
  }, [isLeaving, leavePage])

  async function submit(form: HTMLFormElement) {
    const code = formValue(form, 'code')
    setPending(true)
    const result = await redeemEmailChangeCode(code)
    if (result.ok) {
      setLeaving(true)
      leavePage(result.value.returnUrl)
      return
    }
    setPending(false)
    setSentAgain(false)
    setProblem(result.problem)
  }

  async function sendAgain() {
    const result = await requestEmailChangeEmail(email, returnUrl)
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
                  id: 'changeEmail.code.invalid',
                  defaultMessage: 'Enter the 6-digit code from the email.',
                }),
        }

  if (continuedElsewhereAs !== undefined) {
    return <ContinuedElsewhere email={continuedElsewhereAs} />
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
          id: 'changeEmail.checkEmail.heading',
          defaultMessage: 'Check your new email',
        })}
      </h1>
      <p>
        {intl.formatMessage(
          {
            id: 'changeEmail.checkEmail.sentTo',
            defaultMessage:
              'We sent a link and a code to <strong>{email}</strong>. Open the link, or enter the code here, to change your email.',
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
            id: 'changeEmail.code.label',
            defaultMessage: 'Code',
          })}
        />
        <ProblemAlert problem={isAboutTheField ? undefined : problem} />
        <p role="status" className="text-sm">
          {isSentAgain
            ? intl.formatMessage({
                id: 'changeEmail.sentAgain',
                defaultMessage:
                  'We sent a new email. Its code replaces the last one’s.',
              })
            : null}
        </p>
        <Button type="submit" isPending={isPending}>
          {intl.formatMessage({
            id: 'changeEmail.code.submit',
            defaultMessage: 'Change email',
          })}
        </Button>
      </Form>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onPress={() => void sendAgain()}>
          {intl.formatMessage({
            id: 'changeEmail.sendAgain',
            defaultMessage: 'Send a new email',
          })}
        </Button>
        <Button variant="ghost" onPress={onDifferentEmail}>
          {intl.formatMessage({
            id: 'changeEmail.differentEmail',
            defaultMessage: 'Use a different email',
          })}
        </Button>
        <CancelButton returnUrl={returnUrl} onCancel={leavePage} />
      </div>
    </main>
  )
}

// The link, opened in another tab of this browser, changed the email, and that tab went
// on to the client's request, which completes only once.
function ContinuedElsewhere({ email }: { email: string }) {
  const intl = useIntl()

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      <h1
        ref={focusOnMount}
        tabIndex={-1}
        className="text-2xl font-medium outline-none"
      >
        {intl.formatMessage({
          id: 'changeEmail.changed.heading',
          defaultMessage: 'Your email has changed',
        })}
      </h1>
      <p>
        {intl.formatMessage(
          {
            id: 'changeEmail.changed.continuedElsewhere',
            defaultMessage:
              'Your email is now <strong>{email}</strong>. You can close this tab.',
          },
          { email, strong: (chunks) => <strong>{chunks}</strong> },
        )}
      </p>
    </main>
  )
}

// What can't be changed here, such as when the identity host's sign-in has ended. Going
// back to the client's request asks to sign in again, then comes back here.
function CantChange({
  problem,
  returnUrl,
}: {
  problem: Problem
  returnUrl: string
}) {
  const intl = useIntl()
  const leavePage = useLeavePage()

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-medium">
        {intl.formatMessage({
          id: 'changeEmail.heading',
          defaultMessage: 'Change your email',
        })}
      </h1>
      <p>{problemMessage(intl, problem)}</p>
      <Button
        onPress={() => {
          leavePage(returnUrl)
        }}
      >
        {intl.formatMessage({
          id: 'changeEmail.cantChange.continue',
          defaultMessage: 'Continue',
        })}
      </Button>
    </main>
  )
}

// Back to the client's request, which completes with the email unchanged.
function CancelButton({
  returnUrl,
  onCancel,
}: {
  returnUrl: string
  onCancel: (url: string) => void
}) {
  const intl = useIntl()

  return (
    <Button
      variant="ghost"
      onPress={() => {
        onCancel(returnUrl)
      }}
    >
      {intl.formatMessage({
        id: 'changeEmail.cancel',
        defaultMessage: 'Cancel',
      })}
    </Button>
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
