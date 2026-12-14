import { expectNoAccessibilityViolations } from '@bryandrenner/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderRoute } from './support/render-route.tsx'
import { problem, stubSignInApi } from './support/stub-sign-in-api.ts'

// As the email change email links to it, with the token in the fragment.
const LINK_PATH = '/change-email/link#the-token'
const NEW_EMAIL = 'new@example.test'

const LINK_EMAIL = '/api/email-change/link/email'
const LINK = '/api/email-change/link'

function linkFor(email: string) {
  return () => Response.json({ email })
}

describe('the email change link’s page', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  // So that an email scanner that opens the link first doesn't use it up.
  it('asks its owner to confirm the new email, without using the link', async () => {
    const calls = stubSignInApi({ [LINK_EMAIL]: linkFor(NEW_EMAIL) })

    const { screen } = await renderRoute(LINK_PATH)

    await expect
      .element(
        screen.getByRole('heading', { level: 1, name: 'Change your email' }),
      )
      .toBeVisible()
    await expect
      .element(screen.getByText(/Confirm that you want/))
      .toHaveTextContent(
        `Confirm that you want to change your B2C Starter email to ${NEW_EMAIL}.`,
      )
    await expect
      .element(
        screen.getByRole('button', { name: `Change email to ${NEW_EMAIL}` }),
      )
      .toBeVisible()
    expect(document.title).toBe('Change your email · B2C Starter')
    expect(calls).toEqual([{ path: LINK_EMAIL, body: { token: 'the-token' } }])
  })

  it('has no accessibility violations', async () => {
    stubSignInApi({ [LINK_EMAIL]: linkFor(NEW_EMAIL) })
    const { screen } = await renderRoute(LINK_PATH)

    await expect
      .element(screen.getByRole('heading', { name: 'Change your email' }))
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
  })

  // In the browser that asked, which goes back to the client's request.
  it('changes the email once confirmed, then goes where it was asked to return to', async () => {
    const calls = stubSignInApi({
      [LINK_EMAIL]: linkFor(NEW_EMAIL),
      [LINK]: () =>
        Response.json({ email: NEW_EMAIL, returnUrl: '/connect/authorize' }),
    })
    const { leavePage, screen } = await renderRoute(LINK_PATH)

    await screen
      .getByRole('button', { name: `Change email to ${NEW_EMAIL}` })
      .click()

    await vi.waitFor(() => {
      expect(leavePage).toHaveBeenCalledWith('/connect/authorize')
    })
    expect(calls.at(-1)).toEqual({ path: LINK, body: { token: 'the-token' } })
  })

  // In another browser, which leaves the browser that asked to go on.
  it('says that the email changed, when the browser that asked goes on', async () => {
    stubSignInApi({
      [LINK_EMAIL]: linkFor(NEW_EMAIL),
      [LINK]: () => Response.json({ email: NEW_EMAIL, returnUrl: null }),
    })
    const { leavePage, screen } = await renderRoute(LINK_PATH)

    await screen
      .getByRole('button', { name: `Change email to ${NEW_EMAIL}` })
      .click()

    const heading = screen.getByRole('heading', {
      name: 'Your email has changed',
    })
    await expect.element(heading).toHaveFocus()
    await expect
      .element(screen.getByText(/Your email is now/))
      .toHaveTextContent(
        `Your email is now ${NEW_EMAIL}. The browser where you asked to change it carries on from here, and you can close this tab.`,
      )
    expect(leavePage).not.toHaveBeenCalled()
    await expectNoAccessibilityViolations(screen.container)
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
  ])(
    'says why the email didn’t change, for %s',
    async (code, status, expected) => {
      stubSignInApi({
        [LINK_EMAIL]: linkFor(NEW_EMAIL),
        [LINK]: () => problem(status, code),
      })
      const { leavePage, screen } = await renderRoute(LINK_PATH)

      await screen
        .getByRole('button', { name: `Change email to ${NEW_EMAIL}` })
        .click()

      await expect
        .element(screen.getByRole('alert'))
        .toHaveTextContent(expected)
      expect(leavePage).not.toHaveBeenCalled()
    },
  )

  it('says that a used, expired, or replaced link doesn’t work', async () => {
    stubSignInApi({ [LINK_EMAIL]: () => problem(400, 'emailChangeExpired') })
    const { screen } = await renderRoute(LINK_PATH)

    await expect
      .element(screen.getByRole('heading', { name: 'This link doesn’t work' }))
      .toBeVisible()
    await expect
      .element(
        screen.getByText(
          'This link or code has expired, been used, or been replaced by a newer email. Ask for a new email.',
        ),
      )
      .toBeVisible()
    await expect
      .element(
        screen.getByText(
          'To ask for one, change your email again from your account settings.',
        ),
      )
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
  })

  it('says that a link without its token doesn’t work, without asking', async () => {
    const calls = stubSignInApi({})

    const { screen } = await renderRoute('/change-email/link')

    await expect
      .element(screen.getByRole('heading', { name: 'This link doesn’t work' }))
      .toBeVisible()
    expect(calls).toEqual([])
  })
})
