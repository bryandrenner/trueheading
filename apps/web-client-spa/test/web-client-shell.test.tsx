import { expectNoAccessibilityViolations } from '@bryandrenner/browser-testing/accessibility'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type Locator, page, userEvent } from 'vitest/browser'
import { renderRoute } from './support/render-route.tsx'
import { businessItems, stubApi } from './support/stub-api.ts'

const LIST = 'GET /api/business-items'

// Wider than the rail of icons, and narrower than the panel, which shows each link's
// label, which the rail hides from sight, but not from screen readers.
const RAIL_MAX_WIDTH = 100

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

  it('collapses the navigation to a rail, and expands it again', async () => {
    stubApi()
    const { screen } = await renderRoute('/')
    const nav = screen.getByRole('navigation', { name: 'Main' })

    await screen.getByRole('button', { name: 'Collapse navigation' }).click()

    await expect
      .element(screen.getByRole('button', { name: 'Expand navigation' }))
      .toHaveAttribute('aria-expanded', 'false')
    await expect
      .element(nav.getByRole('link', { name: 'Home' }))
      .toHaveAttribute('aria-current', 'page')
    await expect
      .element(nav.getByRole('link', { name: 'Business items' }))
      .toBeVisible()
    await expect.poll(() => widthOf(nav)).toBeLessThan(RAIL_MAX_WIDTH)
    await expectNoAccessibilityViolations(screen.container)

    await screen.getByRole('button', { name: 'Expand navigation' }).click()

    await expect.poll(() => widthOf(nav)).toBeGreaterThan(RAIL_MAX_WIDTH)
    await expect
      .element(screen.getByRole('button', { name: 'Collapse navigation' }))
      .toHaveAttribute('aria-expanded', 'true')
  })

  it('names each of the rail’s links in a tooltip, on hover and on keyboard focus', async () => {
    stubApi()
    const { screen } = await renderRoute('/')
    const nav = screen.getByRole('navigation', { name: 'Main' })
    await screen.getByRole('button', { name: 'Collapse navigation' }).click()

    await nav.getByRole('link', { name: 'Business items' }).hover()

    // The tooltip is outside the rendered route, at the end of the document's body.
    await expect
      .element(page.getByRole('tooltip', { name: 'Business items' }))
      .toBeVisible()

    // From the toggle, past the product's name and the user's menu.
    await userEvent.tab()
    await userEvent.tab()
    await userEvent.tab()
    await expect.element(nav.getByRole('link', { name: 'Home' })).toHaveFocus()
    await expect
      .element(page.getByRole('tooltip', { name: 'Home' }))
      .toBeVisible()
  })

  it('remembers whether the navigation is collapsed', async () => {
    stubApi()
    const first = await renderRoute('/')
    await first.screen
      .getByRole('button', { name: 'Collapse navigation' })
      .click()
    await first.screen.unmount()

    const second = await renderRoute('/')

    await expect
      .element(second.screen.getByRole('button', { name: 'Expand navigation' }))
      .toBeVisible()
    expect(
      widthOf(second.screen.getByRole('navigation', { name: 'Main' })),
    ).toBeLessThan(RAIL_MAX_WIDTH)
  })

  it('goes to a page from the rail', async () => {
    stubApi({ [LIST]: () => businessItems() })
    const { router, screen } = await renderRoute('/')
    await screen.getByRole('button', { name: 'Collapse navigation' }).click()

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

function widthOf(locator: Locator): number {
  return locator.element().getBoundingClientRect().width
}
