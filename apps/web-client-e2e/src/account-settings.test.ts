import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import {
  chooseFromUserMenu,
  enterCode,
  expectLandingView,
  navigateTo,
  signUp,
} from './support/journeys.ts'
import { readEmailChangeCode, readSignInEmail } from './support/mailpit.ts'
import { WEB_CLIENT_URL } from './support/system.ts'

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

  test('changes the email with a code', async ({ page, request }) => {
    const oldEmail = await signUp(page, request, 'Dorothy Vaughan')
    const newEmail = `changed-${randomUUID()}@example.test`
    await chooseFromUserMenu(page, 'Dorothy Vaughan', 'Account settings')

    await page
      .getByRole('main')
      .getByRole('button', { name: 'Change email' })
      .click()
    await expect(
      page.getByRole('heading', { name: 'Change your email' }),
    ).toBeVisible()
    await expect(page.getByText(oldEmail)).toBeVisible()
    await expectNoAccessibilityViolations(page)
    await page.getByRole('textbox', { name: 'New email' }).fill(newEmail)
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(
      page.getByRole('heading', { name: 'Check your new email' }),
    ).toBeVisible()
    await expectNoAccessibilityViolations(page)
    await page
      .getByRole('textbox', { name: 'Code' })
      .fill(await readEmailChangeCode(request, newEmail))
    await page.getByRole('button', { name: 'Change email' }).click()

    await expect(page).toHaveURL(`${WEB_CLIENT_URL}/account?emailChanged=true`)
    const settings = page.getByRole('main')
    await expect(
      settings.getByText(`Your email is now ${newEmail}.`),
    ).toBeVisible()
    await expect(
      settings.getByRole('definition').getByText(newEmail, { exact: true }),
    ).toBeVisible()
    await expectNoAccessibilityViolations(page)

    // The new address signs in as the same user.
    await chooseFromUserMenu(page, 'Dorothy Vaughan', 'Sign out')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('textbox', { name: 'Email' }).fill(newEmail)
    await page.getByRole('button', { name: 'Continue' }).click()
    await enterCode(page, (await readSignInEmail(request, newEmail, 2)).code)
    await expectLandingView(page, 'Dorothy Vaughan')
  })
})
