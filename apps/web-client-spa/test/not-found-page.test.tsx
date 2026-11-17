import { afterEach, describe, expect, it, vi } from 'vitest'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import { renderRoute } from './support/render-route.tsx'
import { me, stubApi } from './support/stub-api.ts'

describe('a route the web client does not have', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('says that the page was not found', async () => {
    const { screen } = await renderRoute('/no/such/route')

    await expect
      .element(screen.getByRole('heading', { name: 'Page not found' }))
      .toBeVisible()
  })

  it('links to the home page, staying in the SPA', async () => {
    stubApi({ 'GET /api/internal/me': () => me() })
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
