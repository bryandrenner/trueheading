import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import { renderRoute } from './support/render-route.tsx'
import { businessItems, stubApi } from './support/stub-api.ts'

const LIST = 'GET /api/business-items'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('on a wide screen', () => {
  beforeEach(async () => {
    await page.viewport(1280, 800)
  })

  it('shows the navigation beside the page, marking the current page', async () => {
    stubApi()
    const { screen } = await renderRoute('/')
    const nav = screen.getByRole('navigation', { name: 'Main' })

    await expect
      .element(nav.getByRole('link', { name: 'Home' }))
      .toHaveAttribute('aria-current', 'page')
    await expect
      .element(nav.getByRole('link', { name: 'Business items' }))
      .not.toHaveAttribute('aria-current')
    await expectNoAccessibilityViolations(screen.container)
  })

  it('marks Business items as current on each of its pages', async () => {
    stubApi()
    const { screen } = await renderRoute('/business-items/~/new')

    await expect
      .element(
        screen
          .getByRole('navigation', { name: 'Main' })
          .getByRole('link', { name: 'Business items' }),
      )
      .toHaveAttribute('aria-current', 'page')
  })

  it('goes to a page from the navigation, without leaving the web client', async () => {
    stubApi({ [LIST]: () => businessItems() })
    const { leavePage, router, screen } = await renderRoute('/')

    await screen
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Business items' })
      .click()

    await expect
      .element(
        screen.getByRole('heading', { level: 1, name: 'Business items' }),
      )
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/business-items')
    expect(leavePage).not.toHaveBeenCalled()
  })

  it('goes home from the product’s name', async () => {
    stubApi({ [LIST]: () => businessItems() })
    const { router, screen } = await renderRoute('/business-items')

    await screen.getByRole('link', { name: 'B2C Starter' }).click()

    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'B2C Starter' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/')
  })

  it('hides and shows the navigation, and remembers which', async () => {
    stubApi()
    const first = await renderRoute('/')

    await first.screen.getByRole('button', { name: 'Hide navigation' }).click()

    await expect
      .element(first.screen.getByRole('navigation'))
      .not.toBeInTheDocument()
    await first.screen.unmount()

    const second = await renderRoute('/')
    await expect
      .element(second.screen.getByRole('navigation'))
      .not.toBeInTheDocument()
    await second.screen.getByRole('button', { name: 'Show navigation' }).click()
    await expect
      .element(second.screen.getByRole('navigation', { name: 'Main' }))
      .toBeVisible()
  })
})

describe('on a narrow screen', () => {
  beforeEach(async () => {
    await page.viewport(390, 844)
  })

  it('opens the navigation in a sheet, which closes once the user follows a link', async () => {
    stubApi({ [LIST]: () => businessItems() })
    const { router, screen } = await renderRoute('/')
    await expect.element(screen.getByRole('navigation')).not.toBeInTheDocument()

    await screen.getByRole('button', { name: 'Show navigation' }).click()
    const sheet = page.getByRole('dialog', { name: 'B2C Starter' })
    await expect.element(sheet).toBeVisible()
    await expectNoAccessibilityViolations(sheet.element())
    await sheet.getByRole('link', { name: 'Business items' }).click()

    await expect.element(sheet).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/business-items')
  })
})
