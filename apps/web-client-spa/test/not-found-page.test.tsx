import { describe, expect, it } from 'vitest'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import { renderRoute } from './support/render-route.tsx'

describe('a route the web client does not have', () => {
  it('says that the page was not found', async () => {
    const { screen } = await renderRoute('/no/such/route')

    await expect
      .element(screen.getByRole('heading', { name: 'Page not found' }))
      .toBeVisible()
  })

  it('links to the home page, staying in the SPA', async () => {
    const { router, screen } = await renderRoute('/no/such/route')

    await screen.getByRole('link', { name: 'Go to the home page' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'B2C Starter' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/')
  })

  it('has no accessibility violations', async () => {
    const { screen } = await renderRoute('/no/such/route')

    await expectNoAccessibilityViolations(screen.container)
  })
})
