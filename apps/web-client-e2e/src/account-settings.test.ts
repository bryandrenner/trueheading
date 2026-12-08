import { randomUUID } from 'node:crypto'
import { expect, type Page, test } from '@playwright/test'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import {
  chooseFromUserMenu,
  enterCode,
  expectLandingView,
  navigateTo,
  signUp,
} from './support/journeys.ts'
import {
  readEmailChangedNotice,
  readEmailChangeEmail,
  readSignInEmail,
} from './support/mailpit.ts'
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
    await askToChangeEmail(page, 'Dorothy Vaughan', oldEmail, newEmail)

    await page
      .getByRole('textbox', { name: 'Code' })
      .fill((await readEmailChangeEmail(request, newEmail)).code)
    await page.getByRole('button', { name: 'Change email' }).click()

    await expectEmailChanged(page, newEmail)

    // The old address is told, so that its owner notices a change they didn't make.
    expect(await readEmailChangedNotice(request, oldEmail)).toContain(
      `changed from this address to ${newEmail} on `,
    )

    // The new address signs in as the same user.
    await chooseFromUserMenu(page, 'Dorothy Vaughan', 'Sign out')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('textbox', { name: 'Email' }).fill(newEmail)
    await page.getByRole('button', { name: 'Continue' }).click()
    await enterCode(page, (await readSignInEmail(request, newEmail, 2)).code)
    await expectLandingView(page, 'Dorothy Vaughan')
  })

  // The link opens in a new tab, as from an email, which goes on, while the tab that
  // asked says that it changed, rather than going on too.
  test('changes the email with the link, in the browser that asked', async ({
    page,
    request,
  }) => {
    const oldEmail = await signUp(page, request, 'Katherine Johnson')
    const newEmail = `linked-${randomUUID()}@example.test`
    await askToChangeEmail(page, 'Katherine Johnson', oldEmail, newEmail)
    const { link } = await readEmailChangeEmail(request, newEmail)

    const linkTab = await page.context().newPage()
    await linkTab.goto(link)
    await expectNoAccessibilityViolations(linkTab)
    await linkTab
      .getByRole('button', { name: `Change email to ${newEmail}` })
      .click()

    await expectEmailChanged(linkTab, newEmail)
    await expect(
      page.getByRole('heading', { name: 'Your email has changed' }),
    ).toBeVisible()
    await expect(
      page.getByText(`Your email is now ${newEmail}. You can close this tab.`),
    ).toBeVisible()
    await expectNoAccessibilityViolations(page)

    // It's been used.
    await linkTab.goto(link)
    await expect(
      linkTab.getByRole('heading', { name: 'This link doesn’t work' }),
    ).toBeVisible()
    await expectNoAccessibilityViolations(linkTab)
  })

  // The link opens in a browser of its own, such as on a phone, which makes the change,
  // and says so, while the browser that asked goes on.
  test('changes the email with the link, in another browser', async ({
    browser,
    page,
    request,
  }) => {
    const oldEmail = await signUp(page, request, 'Christine Darden')
    const newEmail = `linked-elsewhere-${randomUUID()}@example.test`
    await askToChangeEmail(page, 'Christine Darden', oldEmail, newEmail)
    const { link } = await readEmailChangeEmail(request, newEmail)

    // As a new context, it doesn't take the project's options.
    const phoneContext = await browser.newContext({ ignoreHTTPSErrors: true })
    const phone = await phoneContext.newPage()
    await phone.goto(link)
    await phone
      .getByRole('button', { name: `Change email to ${newEmail}` })
      .click()

    await expect(
      phone.getByRole('heading', { name: 'Your email has changed' }),
    ).toBeVisible()
    await expect(
      phone.getByText(`Your email is now ${newEmail}.`),
    ).toBeVisible()
    await expectNoAccessibilityViolations(phone)
    await expectEmailChanged(page, newEmail)
    await phoneContext.close()
  })
})

// From account settings, to the identity host's change-email page, which names the
// current email, then emails a link and a code to the new one.
async function askToChangeEmail(
  page: Page,
  name: string,
  oldEmail: string,
  newEmail: string,
) {
  await chooseFromUserMenu(page, name, 'Account settings')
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
}

// Back at account settings, which says that the email changed, and shows it.
async function expectEmailChanged(page: Page, newEmail: string) {
  await expect(page).toHaveURL(`${WEB_CLIENT_URL}/account?emailChanged=true`)
  const settings = page.getByRole('main')
  await expect(
    settings.getByText(`Your email is now ${newEmail}.`),
  ).toBeVisible()
  await expect(
    settings.getByRole('definition').getByText(newEmail, { exact: true }),
  ).toBeVisible()
  await expectNoAccessibilityViolations(page)
}
