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

// As the identity host sends a signed-out visitor there, with where to return to.
const RETURN_URL = '/connect/authorize?client_id=x'
const SIGN_IN_PATH = `/sign-in?ReturnUrl=${encodeURIComponent(RETURN_URL)}`

describe('the sign-in page', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('asks the visitor to sign in', async () => {
    const { screen } = await renderRoute(SIGN_IN_PATH)

    await expect
      .element(
        screen.getByRole('heading', {
          level: 1,
          name: 'Sign in to B2C Starter',
        }),
      )
      .toBeVisible()
  })

  it('has no accessibility violations', async () => {
    const { screen } = await renderRoute(SIGN_IN_PATH)

    await expectNoAccessibilityViolations(screen.container)
  })

  it('asks for the email, with where to return to, then for the code', async () => {
    const calls = stubSignInApi({ '/api/sign-in/email': noContent })
    const { screen } = await renderRoute(SIGN_IN_PATH)

    await continueWith(screen, ' ada@example.test ')

    const heading = screen.getByRole('heading', { name: 'Check your email' })
    await expect.element(heading).toHaveFocus()
    await expect
      .element(screen.getByText(/We sent a link and a code to/))
      .toHaveTextContent(
        'We sent a link and a code to ada@example.test. Open the link in any browser, or enter the code here.',
      )
    expect(calls).toEqual([
      {
        path: '/api/sign-in/email',
        body: { email: 'ada@example.test', returnUrl: RETURN_URL },
      },
    ])
  })

  // As TanStack Router reads them, a number and a list, rather than text.
  it.each(['/sign-in', '/sign-in?ReturnUrl=5', '/sign-in?ReturnUrl=["/"]'])(
    'asks for the email with nowhere to return to at %s',
    async (path) => {
      const calls = stubSignInApi({ '/api/sign-in/email': noContent })
      const { screen } = await renderRoute(path)

      await continueWith(screen, 'ada@example.test')

      await expect
        .element(screen.getByRole('heading', { name: 'Check your email' }))
        .toBeVisible()
      expect(calls).toEqual([
        { path: '/api/sign-in/email', body: { email: 'ada@example.test' } },
      ])
    },
  )

  it('has no accessibility violations once it asks for the code', async () => {
    stubSignInApi({ '/api/sign-in/email': noContent })
    const { screen } = await renderRoute(SIGN_IN_PATH)
    await continueWith(screen, 'ada@example.test')

    await expect
      .element(screen.getByRole('textbox', { name: 'Code' }))
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
  })

  it('shows on the field an email that the identity host refused', async () => {
    stubSignInApi({
      '/api/sign-in/email': () =>
        problem(400, 'badRequest', { errors: { email: ['Not one.'] } }),
    })
    const { screen } = await renderRoute(SIGN_IN_PATH)

    await continueWith(screen, 'ada@example')

    const field = screen.getByRole('textbox', { name: 'Email' })
    await expect.element(field).toHaveAttribute('aria-invalid', 'true')
    await expect
      .element(field)
      .toHaveAccessibleDescription(
        'Enter an email address, such as you@example.com.',
      )
  })

  it.each([
    [
      'tooManySignInEmails',
      429,
      'This address has been sent too many sign-in emails. Try again later.',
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
    stubSignInApi({ '/api/sign-in/email': () => problem(status, code) })
    const { screen } = await renderRoute(SIGN_IN_PATH)

    await continueWith(screen, 'ada@example.test')

    await expect.element(screen.getByRole('alert')).toHaveTextContent(expected)
  })

  it('signs in with the code, then goes where it was asked to return to', async () => {
    const calls = stubSignInApi({
      '/api/sign-in/email': noContent,
      '/api/sign-in/code': () => signedIn(RETURN_URL),
    })
    const { leavePage, screen } = await renderRoute(SIGN_IN_PATH)
    await continueWith(screen, 'ada@example.test')

    await enterCode(screen, '123 456')

    await vi.waitFor(() => {
      expect(leavePage).toHaveBeenCalledWith(RETURN_URL)
    })
    expect(calls.at(-1)).toEqual({
      path: '/api/sign-in/code',
      body: { code: '123 456' },
    })
  })

  it('shows on the field a wrong code, with how many more tries are left', async () => {
    stubSignInApi({
      '/api/sign-in/email': noContent,
      '/api/sign-in/code': () => problem(400, 'wrongCode', { attemptsLeft: 4 }),
    })
    const { leavePage, screen } = await renderRoute(SIGN_IN_PATH)
    await continueWith(screen, 'ada@example.test')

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
      'signInExpired',
      'This link or code has expired, been used, or been replaced by a newer email. Ask for a new email.',
    ],
    [
      'tooManyWrongCodes',
      'Too many wrong codes were entered. Ask for a new email.',
    ],
  ])('asks for a new email, for %s', async (code, expected) => {
    stubSignInApi({
      '/api/sign-in/email': noContent,
      '/api/sign-in/code': () => problem(400, code),
    })
    const { screen } = await renderRoute(SIGN_IN_PATH)
    await continueWith(screen, 'ada@example.test')

    await enterCode(screen, '123456')

    await expect.element(screen.getByRole('alert')).toHaveTextContent(expected)
  })

  it('sends a new email to the same address when asked', async () => {
    const calls = stubSignInApi({ '/api/sign-in/email': noContent })
    const { screen } = await renderRoute(SIGN_IN_PATH)
    await continueWith(screen, 'ada@example.test')

    await screen.getByRole('button', { name: 'Send a new email' }).click()

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent(
        'We sent a new email. Its link and code replace the last one’s.',
      )
    expect(calls).toHaveLength(2)
    expect(calls[1]?.body).toEqual({
      email: 'ada@example.test',
      returnUrl: RETURN_URL,
    })
  })

  it('goes back to the email, as it was typed, to use a different one', async () => {
    stubSignInApi({ '/api/sign-in/email': noContent })
    const { screen } = await renderRoute(SIGN_IN_PATH)
    await continueWith(screen, 'ada@example.test')

    await screen.getByRole('button', { name: 'Use a different email' }).click()

    await expect
      .element(screen.getByRole('textbox', { name: 'Email' }))
      .toHaveValue('ada@example.test')
  })

  it('says when the browser is offline', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(
      new TypeError('Failed to fetch'),
    )
    const { screen } = await renderRoute(SIGN_IN_PATH)

    await continueWith(screen, 'ada@example.test')

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'You seem to be offline. Check your connection, and try again.',
      )
  })
})

type Screen = Awaited<ReturnType<typeof renderRoute>>['screen']

async function continueWith(screen: Screen, email: string) {
  await userEvent.fill(screen.getByRole('textbox', { name: 'Email' }), email)
  await screen.getByRole('button', { name: 'Continue' }).click()
}

async function enterCode(screen: Screen, code: string) {
  await userEvent.fill(screen.getByRole('textbox', { name: 'Code' }), code)
  await screen.getByRole('button', { name: 'Sign in' }).click()
}
