import { describe, expect, it } from 'vitest'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import { renderRoute } from './support/render-route.tsx'

describe('the sign-in page', () => {
  // As the identity host sends a signed-out visitor there, with where to return to.
  const SIGN_IN_PATH =
    '/sign-in?ReturnUrl=%2Fconnect%2Fauthorize%3Fclient_id%3Dx'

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
})
