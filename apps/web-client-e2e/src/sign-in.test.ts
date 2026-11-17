import { randomUUID } from 'node:crypto'
import { expect, type Page, test } from '@playwright/test'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import { countEmails, readSignInEmail } from './support/mailpit.ts'
import { PUBLIC_WEBSITE_URL, WEB_CLIENT_URL } from './support/system.ts'

/**
 * A visitor arrives at the homepage, opens the web client, which sends them to the
 * identity host to sign in, and proves their email with the link or the code from the
 * email, which Mailpit keeps. The first time, they join, with a name, an age attestation,
 * and the terms and privacy policy, then land on the landing view, which greets them by
 * name. Each test signs in as a new email, so that it's independent of what's already in
 * the database.
 */
test.describe('signing up to the web client', () => {
  test('with the link from the email', async ({ page, request }) => {
    const email = await askToSignInWithNewEmail(page)
    const { link } = await readSignInEmail(request, email)

    await page.goto(link)
    const confirm = page.getByRole('button', { name: `Sign in as ${email}` })
    await expect(confirm).toBeVisible()
    await expectNoAccessibilityViolations(page)
    await confirm.click()

    await join(page, 'Ada Lovelace')
    await expectLandingView(page, 'Ada Lovelace')
  })

  test('with the code from the email', async ({ page, request }) => {
    const email = await askToSignInWithNewEmail(page)
    await enterCode(page, (await readSignInEmail(request, email)).code)

    await join(page, 'Grace Hopper')
    await expectLandingView(page, 'Grace Hopper')
  })

  test('joins once, and signs in without joining again', async ({
    page,
    request,
  }) => {
    const email = await askToSignInWithNewEmail(page)
    await enterCode(page, (await readSignInEmail(request, email)).code)
    await join(page, 'Katherine Johnson')
    await expectLandingView(page, 'Katherine Johnson')

    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(
      page.getByRole('heading', { name: 'You’re signed out' }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('textbox', { name: 'Email' }).fill(email)
    await page.getByRole('button', { name: 'Continue' }).click()
    await enterCode(page, (await readSignInEmail(request, email, 2)).code)

    await expectLandingView(page, 'Katherine Johnson')
  })

  test('links to the terms and the privacy policy, on the public website', async ({
    page,
    request,
  }) => {
    const email = await askToSignInWithNewEmail(page)
    await enterCode(page, (await readSignInEmail(request, email)).code)

    for (const [link, heading, path] of [
      ['Read the terms of service', 'Terms of service', '/terms'],
      ['Read the privacy policy', 'Privacy policy', '/privacy'],
    ] as const) {
      const opened = page.context().waitForEvent('page')
      await page.getByRole('link', { name: link }).click()
      const document = await opened

      await expect(document.getByRole('heading', { level: 1 })).toHaveText(
        heading,
      )
      expect(new URL(document.url()).href).toMatch(
        new RegExp(`^${PUBLIC_WEBSITE_URL}${path}/?$`),
      )
      await expect(document.getByText(/^Version \S+$/)).toBeVisible()
      await expectNoAccessibilityViolations(document)
      await document.close()
    }
  })
})

/**
 * A contributing developer signs in as a demo user, whom the DB seeder seeds as `just
 * start` starts, with the code from the email, and lands on the landing view at once,
 * since the demo user has joined. A developer may sign in as them too, so the test waits
 * for one more email than Mailpit already has.
 */
test.describe('signing in as a demo user', () => {
  test('lands on the landing view, without joining', async ({
    page,
    request,
  }) => {
    const email = 'amara@example.test'
    const sent = await countEmails(request, email)

    await page.goto(WEB_CLIENT_URL)
    await page.getByRole('textbox', { name: 'Email' }).fill(email)
    await page.getByRole('button', { name: 'Continue' }).click()
    await enterCode(
      page,
      (await readSignInEmail(request, email, sent + 1)).code,
    )

    await expectLandingView(page, 'Amara Okafor')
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

async function enterCode(page: Page, code: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Code' }).fill(code)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}

// The web client's join step, which a new user sees once signed in. Each box is checked
// by its label, as a person does, since React Aria hides its input beneath it.
async function join(page: Page, name: string): Promise<void> {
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
async function expectLandingView(page: Page, name: string): Promise<void> {
  await expect(page).toHaveURL(`${WEB_CLIENT_URL}/`)
  const greeting = page.getByText(
    new RegExp(`^Good (morning|afternoon|evening), ${name}$`),
  )
  await expect(greeting).toBeVisible()
  await expectNoAccessibilityViolations(page)
}
