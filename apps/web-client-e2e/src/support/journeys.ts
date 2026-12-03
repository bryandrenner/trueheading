import { randomUUID } from 'node:crypto'
import { type APIRequestContext, expect, type Page } from '@playwright/test'
import { expectNoAccessibilityViolations } from './accessibility.ts'
import { readSignInEmail } from './mailpit.ts'
import { PUBLIC_WEBSITE_URL, WEB_CLIENT_URL } from './system.ts'

// From the homepage to the identity host's request for an email, and on until the
// email is sent. Returns the email, which no other test uses.
export async function askToSignInWithNewEmail(page: Page): Promise<string> {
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

export async function enterCode(page: Page, code: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Code' }).fill(code)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}

// The web client's join step, which a new user sees once signed in. Each box is checked
// by its label, as a person does, since React Aria hides its input beneath it.
export async function join(page: Page, name: string): Promise<void> {
  await expect(page).toHaveURL(`${WEB_CLIENT_URL}/`)
  await expect(
    page.getByRole('heading', { name: 'Join B2C Starter' }),
  ).toBeVisible()
  await expectNoAccessibilityViolations(page)

  await page.getByRole('textbox', { name: 'Your name' }).fill(name)
  for (const label of [
    /^I’m at least \d+ years old$/,
    'I accept the terms of service',
    'I accept the privacy policy',
  ]) {
    await page.getByText(label, { exact: true }).click()
    await expect(page.getByRole('checkbox', { name: label })).toBeChecked()
  }
  await page.getByRole('button', { name: 'Join' }).click()
}

// Back at the web client, signed in and joined, once the API, which the BFF calls with
// the user's access token, has said who they are.
export async function expectLandingView(
  page: Page,
  name: string,
): Promise<void> {
  await expect(page).toHaveURL(`${WEB_CLIENT_URL}/`)
  const greeting = page.getByText(
    new RegExp(`^Good (morning|afternoon|evening), ${name}$`),
  )
  await expect(greeting).toBeVisible()
  await expectNoAccessibilityViolations(page)
}

/**
 * Signs up as a new email, with the code from the email, and joins, landing on the
 * landing view, so that what a journey adds afterwards is its own. Returns the email.
 */
export async function signUp(
  page: Page,
  request: APIRequestContext,
  name: string,
): Promise<string> {
  const email = await askToSignInWithNewEmail(page)
  await enterCode(page, (await readSignInEmail(request, email)).code)
  await join(page, name)
  await expectLandingView(page, name)
  return email
}

/**
 * Signs in as a user who has joined, such as in a second browser, with the code from the
 * `nth` email to them, landing on the landing view.
 */
export async function signIn(
  page: Page,
  request: APIRequestContext,
  email: string,
  nth: number,
): Promise<void> {
  await page.goto(WEB_CLIENT_URL)
  await page.getByRole('textbox', { name: 'Email' }).fill(email)
  await page.getByRole('button', { name: 'Continue' }).click()
  await enterCode(page, (await readSignInEmail(request, email, nth)).code)
  await expect(page).toHaveURL(`${WEB_CLIENT_URL}/`)
}

/** Follows a link in the app shell's navigation, such as to "Business items". */
export async function navigateTo(page: Page, link: string): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: link })
    .click()
}

/**
 * Chooses an item from the user menu in the app shell's header, such as "Sign out",
 * for the user that it calls `name`.
 */
export async function chooseFromUserMenu(
  page: Page,
  name: string,
  item: string,
): Promise<void> {
  await page.getByRole('button', { name: `Account: ${name}` }).click()
  await page.getByRole('menuitem', { name: item }).click()
}
