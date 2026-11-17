import { randomUUID } from 'node:crypto'
import { expect, type Page, test } from '@playwright/test'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import { readSignInEmail } from './support/mailpit.ts'
import { PUBLIC_WEBSITE_URL, WEB_CLIENT_URL } from './support/system.ts'

/**
 * A visitor arrives at the homepage, opens the web client, which sends them to the
 * identity host to sign in, and proves their email with the link or the code from the
 * email, which Mailpit keeps. Each test signs in as a new email, so that it's
 * independent of what's already in the database.
 */
test.describe('signing in to the web client', () => {
  test('with the link from the email', async ({ page, request }) => {
    const email = await askToSignInWithNewEmail(page)
    const { link } = await readSignInEmail(request, email)

    await page.goto(link)
    const confirm = page.getByRole('button', { name: `Sign in as ${email}` })
    await expect(confirm).toBeVisible()
    await expectNoAccessibilityViolations(page)
    await confirm.click()

    await expectLandingView(page, email)
  })

  test('with the code from the email', async ({ page, request }) => {
    const email = await askToSignInWithNewEmail(page)
    const { code } = await readSignInEmail(request, email)

    await page.getByRole('textbox', { name: 'Code' }).fill(code)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()

    await expectLandingView(page, email)
  })
})

// From the homepage to the identity host's request for an email, and on until the
// email is sent. Returns the email, which no other test uses.
async function askToSignInWithNewEmail(page: Page): Promise<string> {
  const email = `sign-in-${randomUUID()}@example.test`

  await page.goto(PUBLIC_WEBSITE_URL)
  await expect(
    page.getByRole('heading', { level: 1, name: 'B2C Starter' }),
  ).toBeVisible()
  await expectNoAccessibilityViolations(page)

  await page.goto(WEB_CLIENT_URL)
  await expect(
    page.getByRole('heading', { name: 'Sign in to B2C Starter' }),
  ).toBeVisible()
  await expectNoAccessibilityViolations(page)

  await page.getByRole('textbox', { name: 'Email' }).fill(email)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(
    page.getByRole('heading', { name: 'Check your email' }),
  ).toBeVisible()
  await expectNoAccessibilityViolations(page)

  return email
}

// Back at the web client, signed in, once the API, which the BFF calls with the user's
// access token, has said who they are.
async function expectLandingView(page: Page, email: string): Promise<void> {
  await expect(page).toHaveURL(`${WEB_CLIENT_URL}/`)
  const greeting = page.getByRole('status')
  await expect(greeting).toHaveText(/^Good (morning|afternoon|evening), /)
  await expect(greeting).toContainText(email)
  await expectNoAccessibilityViolations(page)
}
