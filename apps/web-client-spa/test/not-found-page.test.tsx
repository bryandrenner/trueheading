import { expectNoAccessibilityViolations } from '@bryandrenner/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { renderRoute } from './support/render-route.tsx'
import { stubApi } from './support/stub-api.ts'

describe('a route the web client does not have', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('says that the page was not found, in the app shell', async () => {
    // Wide enough for the navigation to show beside the page, rather than in a sheet.
    await page.viewport(1280, 800)
    stubApi()
    const { screen } = await renderRoute('/no/such/route')

    await expect
      .element(screen.getByRole('heading', { name: 'Page not found' }))
      .toBeVisible()
    await expect
      .element(
        screen
          .getByRole('navigation', { name: 'Main' })
          .getByRole('link', { name: 'Business items' }),
      )
      .toBeInTheDocument()
  })

  // The business items pages moved to `/business-items`, with no redirect.
  it.each(['/items', '/items/new', '/items/widget-1'])(
    'includes %s',
    async (path) => {
      stubApi()
      const { screen } = await renderRoute(path)

      await expect
        .element(screen.getByRole('heading', { name: 'Page not found' }))
        .toBeVisible()
    },
  )

  it('sends a signed-out visitor to sign in first', async () => {
    stubApi({}, null)
    const { leavePage, screen } = await renderRoute('/no/such/route')

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Taking you to sign in…')
    expect(leavePage).toHaveBeenCalledWith(
      '/bff/sign-in?returnUrl=%2Fno%2Fsuch%2Froute',
    )
    await expect
      .element(screen.getByRole('heading', { name: 'Page not found' }))
      .not.toBeInTheDocument()
  })

  it('links to the home page, staying in the SPA', async () => {
    stubApi()
    const { router, screen } = await renderRoute('/no/such/route')

    await screen.getByRole('link', { name: 'Go to the home page' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'B2C Starter' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/')
  })

  it('has no accessibility violations', async () => {
    stubApi()
    const { screen } = await renderRoute('/no/such/route')
    await expect
      .element(screen.getByRole('heading', { name: 'Page not found' }))
      .toBeVisible()

    await expectNoAccessibilityViolations(screen.container)
  })
})
