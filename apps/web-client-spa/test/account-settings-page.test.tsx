import { afterEach, describe, expect, it, vi } from 'vitest'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import { renderRoute } from './support/render-route.tsx'
import {
  badGateway,
  CALLER,
  me,
  SIGNED_IN_USER,
  stubApi,
} from './support/stub-api.ts'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('account settings', () => {
  it('show the user’s display name and email', async () => {
    stubApi()
    const { screen } = await renderRoute('/account')

    await expect
      .element(screen.getByRole('main').getByText(CALLER.displayName))
      .toBeVisible()
    await expect
      .element(screen.getByRole('main').getByText(SIGNED_IN_USER.email))
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
  })

  it('say when the display name can’t be loaded, and try again', async () => {
    let respond = badGateway
    stubApi({ 'GET /api/internal/me': () => respond() })
    const { screen } = await renderRoute('/account')

    await expect
      .element(
        screen
          .getByRole('alert')
          .getByText(
            "We couldn't load your display name. Please try again in a moment.",
          ),
      )
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)

    respond = () => me()
    await screen.getByRole('button', { name: 'Try again' }).click()

    await expect
      .element(screen.getByRole('main').getByText(CALLER.displayName))
      .toBeVisible()
  })
})
