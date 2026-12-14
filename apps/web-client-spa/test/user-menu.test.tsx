import { expectNoAccessibilityViolations } from '@bryandrenner/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { renderRoute } from './support/render-route.tsx'
import {
  badGateway,
  CALLER,
  me,
  SIGNED_IN_USER,
  stubApi,
} from './support/stub-api.ts'

const CHANGED_EMAIL = 'changed@example.test'

const menu = () => page.getByRole('menu')

// The BFF's session has the old email until a call to the API refreshes its tokens, as
// after a change of email in another browser, and the new one after.
function userWithEmailChangedAfterFirstLoad() {
  let loads = 0
  return () =>
    Response.json(
      loads++ === 0
        ? SIGNED_IN_USER
        : { ...SIGNED_IN_USER, email: CHANGED_EMAIL },
    )
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the user menu', () => {
  it('calls the user by their display name, and shows their email in it', async () => {
    stubApi()
    const { screen } = await renderRoute('/')

    await screen.getByRole('button', { name: 'Account: Ada' }).click()

    await expect.element(menu().getByText(CALLER.displayName)).toBeVisible()
    await expect.element(menu().getByText(SIGNED_IN_USER.email)).toBeVisible()
    await expectNoAccessibilityViolations(menu().element())
  })

  it('shows the email that the BFF has once the API has been called', async () => {
    stubApi({}, userWithEmailChangedAfterFirstLoad())
    const { screen } = await renderRoute('/')

    await screen.getByRole('button', { name: 'Account: Ada' }).click()

    await expect.element(menu().getByText(CHANGED_EMAIL)).toBeVisible()
  })

  it('calls the user by their email when the API can’t say their display name', async () => {
    stubApi({ 'GET /api/internal/me': () => badGateway() })
    const { screen } = await renderRoute('/')

    await expect
      .element(
        screen.getByRole('button', {
          name: `Account: ${SIGNED_IN_USER.email}`,
        }),
      )
      .toBeVisible()
  })

  it('calls the user by their email until the API says their display name', async () => {
    let answer: (response: Response) => void = () => undefined
    stubApi({
      'GET /api/internal/me': () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    })
    const { screen } = await renderRoute('/')

    await expect
      .element(
        screen.getByRole('button', {
          name: `Account: ${SIGNED_IN_USER.email}`,
        }),
      )
      .toBeVisible()
    answer(me())
    await expect
      .element(screen.getByRole('button', { name: 'Account: Ada' }))
      .toBeVisible()
  })

  it('signs out at the BFF, naming the session', async () => {
    stubApi()
    const { leavePage, screen } = await renderRoute('/')

    await screen.getByRole('button', { name: 'Account: Ada' }).click()
    await menu().getByRole('menuitem', { name: 'Sign out' }).click()

    expect(leavePage).toHaveBeenCalledWith(SIGNED_IN_USER.signOutUrl)
  })

  it('opens the account’s settings', async () => {
    stubApi()
    const { router, screen } = await renderRoute('/')

    await screen.getByRole('button', { name: 'Account: Ada' }).click()
    await menu().getByRole('menuitem', { name: 'Account settings' }).click()

    await expect
      .element(
        screen.getByRole('heading', { level: 1, name: 'Account settings' }),
      )
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/account')
  })

  it('follows the OS’s colour scheme until the user chooses one', async () => {
    stubApi()
    const { screen } = await renderRoute('/')

    await screen.getByRole('button', { name: 'Account: Ada' }).click()

    await expect
      .element(menu().getByRole('menuitemradio', { name: 'System' }))
      .toBeChecked()
  })

  it('applies and remembers the user’s choice of a dark colour scheme', async () => {
    stubApi()
    const { screen } = await renderRoute('/')

    await screen.getByRole('button', { name: 'Account: Ada' }).click()
    await menu().getByRole('menuitemradio', { name: 'Dark' }).click()

    expect(document.documentElement.classList).toContain('dark')
    expect(window.localStorage.getItem('colorScheme')).toBe('dark')
    await screen.getByRole('button', { name: 'Account: Ada' }).click()
    await expect
      .element(menu().getByRole('menuitemradio', { name: 'Dark' }))
      .toBeChecked()
  })

  it('follows the OS again once the user chooses the system’s colour scheme', async () => {
    window.localStorage.setItem('colorScheme', 'dark')
    document.documentElement.classList.add('dark')
    stubApi()
    const { screen } = await renderRoute('/')

    await screen.getByRole('button', { name: 'Account: Ada' }).click()
    await menu().getByRole('menuitemradio', { name: 'System' }).click()

    // This test's browser prefers the light scheme.
    expect(document.documentElement.classList).not.toContain('dark')
    expect(window.localStorage.getItem('colorScheme')).toBeNull()
  })
})
