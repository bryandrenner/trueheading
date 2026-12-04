import { expect, test } from '@playwright/test'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import {
  chooseFromUserMenu,
  expectLandingView,
  navigateTo,
  signUp,
} from './support/journeys.ts'

/**
 * A user changes their details in account settings, which they reach from the user menu.
 * Each test signs up as a new email, so that it changes no one else's details, such as a
 * demo user's.
 */
test.describe('account settings', () => {
  test('changes the display name in place', async ({ page, request }) => {
    await signUp(page, request, 'Mary Jackson')
    await chooseFromUserMenu(page, 'Mary Jackson', 'Account settings')
    const settings = page.getByRole('main')

    await settings.getByRole('button', { name: 'Edit display name' }).click()
    const field = settings.getByRole('textbox', { name: 'Display name' })
    await expect(field).toHaveValue('Mary Jackson')
    await expectNoAccessibilityViolations(page)
    await field.fill('Mary Winston Jackson')
    await settings.getByRole('button', { name: 'Save' }).click()

    await expect(settings.getByText('Mary Winston Jackson')).toBeVisible()
    await expect(
      settings.getByRole('button', { name: 'Edit display name' }),
    ).toBeFocused()
    // The user menu uses it at once, without a reload.
    await expect(
      page.getByRole('button', { name: 'Account: Mary Winston Jackson' }),
    ).toBeVisible()
    await expectNoAccessibilityViolations(page)

    await navigateTo(page, 'Home')
    await expectLandingView(page, 'Mary Winston Jackson')

    // The API stored it.
    await page.reload()
    await expectLandingView(page, 'Mary Winston Jackson')
  })
})
