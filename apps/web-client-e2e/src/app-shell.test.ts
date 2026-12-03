import { expect, test } from '@playwright/test'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import { navigateTo, signUp } from './support/journeys.ts'
import { PUBLIC_WEBSITE_URL } from './support/system.ts'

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

/**
 * Every signed-in page ends with a footer, whose links open the public website that
 * `mise start` runs, where the API's settings say it is, in a new tab.
 */
test.describe('the app shell’s footer', () => {
  test('links to the terms, the privacy policy, and the homepage', async ({
    page,
    request,
  }) => {
    await signUp(page, request, 'Annie Easley')
    await navigateTo(page, 'Business items')
    const footer = page.getByRole('contentinfo')

    await expect(
      footer.getByText(`© ${String(new Date().getFullYear())} B2C Starter`),
    ).toBeVisible()
    for (const [link, heading, path] of [
      ['Terms', 'Terms of service', '/terms'],
      ['Privacy', 'Privacy policy', '/privacy'],
      ['B2C Starter website', 'B2C Starter', '/'],
    ] as const) {
      const opened = page.context().waitForEvent('page')
      await footer
        .getByRole('link', { name: `${link} (opens in a new tab)` })
        .click()
      const document = await opened

      await expect(document.getByRole('heading', { level: 1 })).toHaveText(
        heading,
      )
      expect(new URL(document.url()).href).toMatch(
        new RegExp(`^${PUBLIC_WEBSITE_URL}${path}/?$`),
      )
      await document.close()
    }
    await expectNoAccessibilityViolations(page)
  })
})
