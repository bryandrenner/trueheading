import { expectNoAccessibilityViolations } from '@bryandrenner/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import { renderRoute } from './support/render-route.tsx'
import {
  noContent,
  problem,
  signedIn,
  stubSignInApi,
} from './support/stub-sign-in-api.ts'

// As the identity host sends a signed-in browser there, with the client's request to
// return to.
const RETURN_URL = '/connect/authorize?client_id=x'
const CHANGE_EMAIL_PATH = `/change-email?ReturnUrl=${encodeURIComponent(RETURN_URL)}`
const CURRENT_EMAIL = 'ada@example.test'

const CURRENT = '/api/email-change/current'
const REQUEST = '/api/email-change/email'
const CODE = '/api/email-change/code'
const STATUS = '/api/email-change/status'

// How often the code step checks whether the link was opened instead.
const POLL_INTERVAL_MS = 3000

function signedInAs(email: string) {
  return () => Response.json({ email })
}

describe('the change-email page', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('names the current email, and asks for the new one', async () => {
    stubSignInApi({ [CURRENT]: signedInAs(CURRENT_EMAIL) })
    const { screen } = await renderRoute(CHANGE_EMAIL_PATH)

    await expect
      .element(
        screen.getByRole('heading', { level: 1, name: 'Change your email' }),
      )
      .toBeVisible()
    await expect
      .element(screen.getByText(/Your email is/))
      .toHaveTextContent(
        `Your email is ${CURRENT_EMAIL}. Enter the new one, and we’ll send it a code, to prove it’s yours.`,
      )
    await expect
      .element(screen.getByRole('textbox', { name: 'New email' }))
      .toBeVisible()
    expect(document.title).toBe('Change your email · B2C Starter')
    await expectNoAccessibilityViolations(screen.container)
  })

  it('asks for the code, sent to the new email, with where to return to', async () => {
    const calls = stubSignInApi({
      [CURRENT]: signedInAs(CURRENT_EMAIL),
      [REQUEST]: noContent,
    })
    const { screen } = await renderRoute(CHANGE_EMAIL_PATH)

    await continueWith(screen, ' new@example.test ')

    const heading = screen.getByRole('heading', {
      name: 'Check your new email',
    })
    await expect.element(heading).toHaveFocus()
    await expect
      .element(screen.getByText(/We sent a link and a code to/))
      .toHaveTextContent(
        'We sent a link and a code to new@example.test. Open the link, or enter the code here, to change your email.',
      )
    expect(calls.at(-1)).toEqual({
      path: REQUEST,
      body: { email: 'new@example.test', returnUrl: RETURN_URL },
    })
    await expectNoAccessibilityViolations(screen.container)
  })

  it.each([
    [
      problem(400, 'badRequest', { errors: { email: ['Not one.'] } }),
      'Enter an email address, such as you@example.com.',
    ],
    [
      problem(400, 'currentEmail'),
      'That’s your email already. Enter a different one.',
    ],
  ])('shows on the field a refused email: %#', async (refusal, expected) => {
    stubSignInApi({
      [CURRENT]: signedInAs(CURRENT_EMAIL),
      [REQUEST]: () => refusal,
    })
    const { screen } = await renderRoute(CHANGE_EMAIL_PATH)

    await continueWith(screen, CURRENT_EMAIL)

    const field = screen.getByRole('textbox', { name: 'New email' })
    await expect.element(field).toHaveAttribute('aria-invalid', 'true')
    await expect.element(field).toHaveAccessibleDescription(expected)
  })

  it.each([
    [
      'tooManyEmailChangeEmails',
      429,
      'This address has been sent too many emails to change to it. Try again later.',
    ],
    [
      'tooManyRequests',
      429,
      'Too many emails were asked for. Try again later.',
    ],
    [
      'emailNotSent',
      503,
      'The email couldn’t be sent. Try again in a few minutes.',
    ],
  ])('says why no email was sent, for %s', async (code, status, expected) => {
    stubSignInApi({
      [CURRENT]: signedInAs(CURRENT_EMAIL),
      [REQUEST]: () => problem(status, code),
    })
    const { screen } = await renderRoute(CHANGE_EMAIL_PATH)

    await continueWith(screen, 'new@example.test')

    await expect.element(screen.getByRole('alert')).toHaveTextContent(expected)
  })

  it('changes the email with the code, then goes where it was asked to return to', async () => {
    const calls = stubSignInApi({
      [CURRENT]: signedInAs(CURRENT_EMAIL),
      [REQUEST]: noContent,
      [CODE]: () => signedIn(RETURN_URL),
    })
    const { leavePage, screen } = await renderRoute(CHANGE_EMAIL_PATH)
    await continueWith(screen, 'new@example.test')

    await enterCode(screen, '123 456')

    await vi.waitFor(() => {
      expect(leavePage).toHaveBeenCalledWith(RETURN_URL)
    })
    expect(calls.at(-1)).toEqual({ path: CODE, body: { code: '123 456' } })
  })

  it('shows on the field a wrong code, with how many more tries are left', async () => {
    stubSignInApi({
      [CURRENT]: signedInAs(CURRENT_EMAIL),
      [REQUEST]: noContent,
      [CODE]: () => problem(400, 'wrongCode', { attemptsLeft: 4 }),
    })
    const { leavePage, screen } = await renderRoute(CHANGE_EMAIL_PATH)
    await continueWith(screen, 'new@example.test')

    await enterCode(screen, '000000')

    const field = screen.getByRole('textbox', { name: 'Code' })
    await expect.element(field).toHaveAttribute('aria-invalid', 'true')
    await expect
      .element(field)
      .toHaveAccessibleDescription(
        'That code isn’t right. You can try 4 more times.',
      )
    expect(leavePage).not.toHaveBeenCalled()
  })

  it.each([
    [
      'emailTaken',
      409,
      'Another account has that email, so yours is unchanged. Use a different email.',
    ],
    [
      'emailChangeExpired',
      400,
      'This link or code has expired, been used, or been replaced by a newer email. Ask for a new email.',
    ],
    [
      'tooManyWrongCodes',
      400,
      'Too many wrong codes were entered. Ask for a new email.',
    ],
  ])(
    'says why the email didn’t change, for %s',
    async (code, status, expected) => {
      stubSignInApi({
        [CURRENT]: signedInAs(CURRENT_EMAIL),
        [REQUEST]: noContent,
        [CODE]: () => problem(status, code),
      })
      const { leavePage, screen } = await renderRoute(CHANGE_EMAIL_PATH)
      await continueWith(screen, 'new@example.test')

      await enterCode(screen, '123456')

      await expect
        .element(screen.getByRole('alert'))
        .toHaveTextContent(expected)
      expect(leavePage).not.toHaveBeenCalled()
    },
  )

  // The link, opened in another browser, changed the email, and this tab goes on.
  it('goes where it was asked to return to, once a check sees the email changed', async () => {
    let status: Response = Response.json({ status: 'pending' })
    const calls = stubSignInApi({
      [CURRENT]: signedInAs(CURRENT_EMAIL),
      [REQUEST]: noContent,
      [STATUS]: () => status,
    })
    const { leavePage, screen } = await renderRoute(CHANGE_EMAIL_PATH)
    // Before the code step schedules its first check.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await continueWith(screen, 'new@example.test')

    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
    status = Response.json({ status: 'changed', returnUrl: RETURN_URL })
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)

    await vi.waitFor(() => {
      expect(leavePage).toHaveBeenCalledWith(RETURN_URL)
    })
    expect(calls.filter((call) => call.path === STATUS)).toEqual([
      { path: STATUS, body: {} },
      { path: STATUS, body: {} },
    ])
  })

  // The link, opened in another tab of this browser, went on to the client's request.
  it('says the email changed, once a check sees another tab went on', async () => {
    stubSignInApi({
      [CURRENT]: signedInAs(CURRENT_EMAIL),
      [REQUEST]: noContent,
      [STATUS]: () =>
        Response.json({
          status: 'continuedElsewhere',
          email: 'new@example.test',
        }),
    })
    const { leavePage, screen } = await renderRoute(CHANGE_EMAIL_PATH)
    // Before the code step schedules its first check.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await continueWith(screen, 'new@example.test')

    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)

    const heading = screen.getByRole('heading', {
      name: 'Your email has changed',
    })
    await expect.element(heading).toHaveFocus()
    await expect
      .element(screen.getByText(/Your email is now/))
      .toHaveTextContent(
        'Your email is now new@example.test. You can close this tab.',
      )
    expect(leavePage).not.toHaveBeenCalled()
    // Axe schedules its own work.
    vi.useRealTimers()
    await expectNoAccessibilityViolations(screen.container)
  })

  it('says so, once a check sees the link proved an address another account has', async () => {
    stubSignInApi({
      [CURRENT]: signedInAs(CURRENT_EMAIL),
      [REQUEST]: noContent,
      [STATUS]: () => problem(409, 'emailTaken'),
    })
    const { screen } = await renderRoute(CHANGE_EMAIL_PATH)
    // Before the code step schedules its first check.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await continueWith(screen, 'new@example.test')

    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'Another account has that email, so yours is unchanged. Use a different email.',
      )
  })

  it('stops checking once it stops asking for the code', async () => {
    const calls = stubSignInApi({
      [CURRENT]: signedInAs(CURRENT_EMAIL),
      [REQUEST]: noContent,
      [STATUS]: () => Response.json({ status: 'pending' }),
    })
    const { screen } = await renderRoute(CHANGE_EMAIL_PATH)
    // Before the code step schedules its first check.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await continueWith(screen, 'new@example.test')

    await screen.getByRole('button', { name: 'Use a different email' }).click()
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 2)

    expect(calls.filter((call) => call.path === STATUS)).toEqual([])
  })

  it('sends a new email to the same address when asked', async () => {
    const calls = stubSignInApi({
      [CURRENT]: signedInAs(CURRENT_EMAIL),
      [REQUEST]: noContent,
    })
    const { screen } = await renderRoute(CHANGE_EMAIL_PATH)
    await continueWith(screen, 'new@example.test')

    await screen.getByRole('button', { name: 'Send a new email' }).click()

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent(
        'We sent a new email. Its code replaces the last one’s.',
      )
    expect(calls.filter((call) => call.path === REQUEST)).toHaveLength(2)
  })

  it('goes back to the new email, as it was typed, to use a different one', async () => {
    stubSignInApi({
      [CURRENT]: signedInAs(CURRENT_EMAIL),
      [REQUEST]: noContent,
    })
    const { screen } = await renderRoute(CHANGE_EMAIL_PATH)
    await continueWith(screen, 'new@example.test')

    await screen.getByRole('button', { name: 'Use a different email' }).click()

    await expect
      .element(screen.getByRole('textbox', { name: 'New email' }))
      .toHaveValue('new@example.test')
  })

  it.each([
    ['asking for the new email', false],
    ['asking for the code', true],
  ])(
    'goes back where it was asked to return to on Cancel, %s',
    async (_step, isEmailSent) => {
      stubSignInApi({
        [CURRENT]: signedInAs(CURRENT_EMAIL),
        [REQUEST]: noContent,
      })
      const { leavePage, screen } = await renderRoute(CHANGE_EMAIL_PATH)
      if (isEmailSent) {
        await continueWith(screen, 'new@example.test')
      }

      await screen.getByRole('button', { name: 'Cancel' }).click()

      expect(leavePage).toHaveBeenCalledWith(RETURN_URL)
    },
  )

  it.each(['https://attacker.example.test/', '//attacker.example.test/'])(
    'goes to the signed-in page on Cancel, rather than to %s',
    async (returnUrl) => {
      stubSignInApi({ [CURRENT]: signedInAs(CURRENT_EMAIL) })
      const { leavePage, screen } = await renderRoute(
        `/change-email?ReturnUrl=${encodeURIComponent(returnUrl)}`,
      )

      await screen.getByRole('button', { name: 'Cancel' }).click()

      expect(leavePage).toHaveBeenCalledWith('/signed-in')
    },
  )

  // As TanStack Router reads them, a number and a list, rather than text.
  it.each([
    '/change-email',
    '/change-email?ReturnUrl=5',
    '/change-email?ReturnUrl=["/"]',
  ])('goes to the signed-in page on Cancel at %s', async (path) => {
    stubSignInApi({ [CURRENT]: signedInAs(CURRENT_EMAIL) })
    const { leavePage, screen } = await renderRoute(path)

    await screen.getByRole('button', { name: 'Cancel' }).click()

    expect(leavePage).toHaveBeenCalledWith('/signed-in')
  })

  // Going back to the client's request asks to sign in, then comes back here.
  it('offers to sign in again, once the identity host’s sign-in has ended', async () => {
    stubSignInApi({ [CURRENT]: () => problem(401, 'signedOut') })
    const { leavePage, screen } = await renderRoute(CHANGE_EMAIL_PATH)

    await expect
      .element(
        screen.getByText(
          'Your sign-in has ended. Continue to sign in again, then change your email.',
        ),
      )
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
    await screen.getByRole('button', { name: 'Continue' }).click()

    expect(leavePage).toHaveBeenCalledWith(RETURN_URL)
  })

  it('says when the browser is offline', async () => {
    stubSignInApi({ [CURRENT]: signedInAs(CURRENT_EMAIL) })
    const { screen } = await renderRoute(CHANGE_EMAIL_PATH)
    vi.mocked(globalThis.fetch).mockRejectedValue(
      new TypeError('Failed to fetch'),
    )

    await continueWith(screen, 'new@example.test')

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'You seem to be offline. Check your connection, and try again.',
      )
  })
})

type Screen = Awaited<ReturnType<typeof renderRoute>>['screen']

async function continueWith(screen: Screen, email: string) {
  await userEvent.fill(
    screen.getByRole('textbox', { name: 'New email' }),
    email,
  )
  await screen.getByRole('button', { name: 'Continue' }).click()
}

async function enterCode(screen: Screen, code: string) {
  await userEvent.fill(screen.getByRole('textbox', { name: 'Code' }), code)
  await screen.getByRole('button', { name: 'Change email' }).click()
}
