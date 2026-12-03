import { expect, test } from '@playwright/test'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import { signUp } from './support/journeys.ts'
import { PUBLIC_WEBSITE_URL, WEB_CLIENT_URL } from './support/system.ts'

/**
 * Each GUI follows the OS's colour scheme, through the shared `color-scheme.js`, and stays
 * accessible in the dark one, whose contrast the light journeys don't check. The web
 * client follows the user's own choice instead, once they make one.
 */
test.describe('in the OS’s dark colour scheme', () => {
  test.use({ colorScheme: 'dark' })

  test('the public website is dark', async ({ page }) => {
    await page.goto(PUBLIC_WEBSITE_URL)

    await expect(page.locator('html')).toHaveClass(/\bdark\b/)
    await expectNoAccessibilityViolations(page)
  })

  test('the web client is dark', async ({ page }) => {
    await page.goto(new URL('/signed-out', WEB_CLIENT_URL).href)
    await expect(
      page.getByRole('heading', { name: 'You’re signed out' }),
    ).toBeVisible()

    await expect(page.locator('html')).toHaveClass(/\bdark\b/)
    await expectNoAccessibilityViolations(page)
  })

  test('the web client stays light once the user chooses it', async ({
    page,
    request,
  }) => {
    await signUp(page, request, 'Dorothy Vaughan')
    await expect(page.locator('html')).toHaveClass(/\bdark\b/)

    await page.getByRole('button', { name: 'Account: Dorothy Vaughan' }).click()
    await page.getByRole('menuitemradio', { name: 'Light' }).click()
    await expect(page.locator('html')).not.toHaveClass(/\bdark\b/)
    await page.reload()

    await expect(page.getByText(/, Dorothy Vaughan$/)).toBeVisible()
    await expect(page.locator('html')).not.toHaveClass(/\bdark\b/)
    await expectNoAccessibilityViolations(page)
  })

  test('the sign-in page is dark', async ({ page }) => {
    await page.goto(WEB_CLIENT_URL)
    await expect(page.getByRole('textbox', { name: 'Email' })).toBeVisible()

    await expect(page.locator('html')).toHaveClass(/\bdark\b/)
    await expectNoAccessibilityViolations(page)
  })
})

test('in the OS’s light colour scheme, the web client is light', async ({
  page,
}) => {
  await page.goto(new URL('/signed-out', WEB_CLIENT_URL).href)
  await expect(
    page.getByRole('heading', { name: 'You’re signed out' }),
  ).toBeVisible()

  await expect(page.locator('html')).not.toHaveClass(/\bdark\b/)
})
