import { expect, test } from '@playwright/test'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import { navigateTo, signUp } from './support/journeys.ts'

/**
 * The frame around each signed-in page. On a wide screen, as Playwright's default
 * viewport is, the user collapses the navigation to a rail of icons, each named by a
 * tooltip, and the browser keeps the choice.
 */
test.describe('the app shell’s navigation', () => {
  test('collapses to a rail of icons, and stays collapsed', async ({
    page,
    request,
  }) => {
    await signUp(page, request, 'Evelyn Boyd Granville')

    await page.getByRole('button', { name: 'Collapse navigation' }).click()
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Business items' })
      .hover()

    await expect(
      page.getByRole('tooltip', { name: 'Business items' }),
    ).toBeVisible()

    await navigateTo(page, 'Business items')
    await expect(
      page.getByRole('heading', { level: 1, name: 'Business items' }),
    ).toBeVisible()
    await page.reload()

    await expect(
      page.getByRole('button', { name: 'Expand navigation' }),
    ).toBeVisible()
    await expect(
      page.getByRole('heading', { level: 1, name: 'Business items' }),
    ).toBeVisible()
    await expectNoAccessibilityViolations(page)
  })
})
