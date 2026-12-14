import { expectNoAccessibilityViolations } from '@bryandrenner/browser-testing/accessibility'
import { describe, expect, it } from 'vitest'
import { renderRoute } from './support/render-route.tsx'

describe('a route the identity host does not have', () => {
  it('says that the page was not found', async () => {
    const { screen } = await renderRoute('/no/such/route')

    await expect
      .element(screen.getByRole('heading', { name: 'Page not found' }))
      .toBeVisible()
  })

  it('links to signing in, staying in the SPA', async () => {
    const { router, screen } = await renderRoute('/no/such/route')

    await screen.getByRole('link', { name: 'Go to sign in' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'Sign in to B2C Starter' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/sign-in')
  })

  it('has no accessibility violations', async () => {
    const { screen } = await renderRoute('/no/such/route')

    await expectNoAccessibilityViolations(screen.container)
  })
})
