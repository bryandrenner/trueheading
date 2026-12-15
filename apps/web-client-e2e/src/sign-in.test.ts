import { expect, test } from '@playwright/test'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import {
  askToSignInWithNewEmail,
  chooseFromUserMenu,
  enterCode,
  expectLandingView,
  join,
  navigateTo,
} from './support/journeys.ts'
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

    // Their account's settings, from the user menu, show who they are.
    await chooseFromUserMenu(page, 'Katherine Johnson', 'Account settings')
    const settings = page.getByRole('main')
    await expect(
      settings.getByRole('heading', { name: 'Account settings' }),
    ).toBeVisible()
    await expect(settings.getByText('Katherine Johnson')).toBeVisible()
    await expect(settings.getByText(email)).toBeVisible()
    await expectNoAccessibilityViolations(page)
    await navigateTo(page, 'Home')
    await expectLandingView(page, 'Katherine Johnson')

    await chooseFromUserMenu(page, 'Katherine Johnson', 'Sign out')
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
 * A contributing developer signs in as a demo user, whom the DB seeder seeds as `mise
 * start` starts, with the code from the email, and lands on the landing view at once,
 * since the demo user has joined, with BusinessItems in their team, and in its trash. A developer may sign in as them too, so the test waits
 * for one more email than Mailpit already has.
 */
test.describe('signing in as a demo user', () => {
  test('lands on the landing view, without joining, and has BusinessItems', async ({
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

    // Their team has BusinessItems already.
    await page.goto(`${WEB_CLIENT_URL}/business-items/aurora-lamp`)
    await expect(
      page.getByRole('heading', { name: 'Aurora desk lamp' }),
    ).toBeVisible()
    await expectNoAccessibilityViolations(page)

    // And drafts, in a list of their own, marked as drafts.
    await page.goto(`${WEB_CLIENT_URL}/business-items/~/drafts`)
    await page
      .getByRole('grid', { name: 'Drafts' })
      .getByRole('link', { name: 'elm-planter' })
      .click()
    await expect(
      page.getByRole('heading', { name: 'Elm planter' }),
    ).toBeVisible()
    await expect(page.getByText('Draft', { exact: true })).toBeVisible()
    await expectNoAccessibilityViolations(page)

    // And more than the list's first page.
    await navigateTo(page, 'Business items')
    const items = page.getByRole('grid').getByRole('link')
    await expect(items).toHaveCount(25)
    await page.getByRole('button', { name: 'Load more' }).click()
    await expect(items).not.toHaveCount(25)
    expect(await items.count()).toBeGreaterThan(25)
    await expectNoAccessibilityViolations(page)

    // And items in the trash.
    await page.getByRole('link', { name: 'Trash' }).click()
    await expect(
      page.getByRole('grid', { name: 'Trash' }).getByRole('link'),
    ).toHaveText(['juniper-shelf', 'hazel-crate', 'iris-vase'])
    await expectNoAccessibilityViolations(page)

    // But not at the paths that the business items pages left, which the app shell says
    // it doesn't have.
    await page.goto(`${WEB_CLIENT_URL}/items/aurora-lamp`)
    await expect(
      page.getByRole('heading', { name: 'Page not found' }),
    ).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'Go to the home page' }),
    ).toBeVisible()
    await expectNoAccessibilityViolations(page)
  })
})
