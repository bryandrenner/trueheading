import { expect, type Page, test } from '@playwright/test'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import { signUp } from './support/journeys.ts'
import { WEB_CLIENT_URL } from './support/system.ts'

/**
 * A new user adds a BusinessItem from the landing view, and sees it at its canonical ID,
 * then adds another with the same canonical ID and rank, which the API refuses, by each
 * field, and saves a draft with only a canonical ID. Each test signs up as a new email,
 * whose personal team has no items yet.
 */
test.describe('adding a BusinessItem', () => {
  test('saves it, shows it, and refuses its canonical ID and rank for another', async ({
    page,
    request,
  }) => {
    await signUp(page, request, 'Ada Lovelace')

    await page.getByRole('link', { name: 'Add an item' }).click()
    await expect(page).toHaveURL(`${WEB_CLIENT_URL}/items/new`)
    await expect(
      page.getByRole('heading', { name: 'Add an item' }),
    ).toBeVisible()
    await expectNoAccessibilityViolations(page)
    await fillInItem(page, {
      canonicalId: 'widget-1',
      name: 'Widget',
      rank: '3',
    })
    await page.getByRole('button', { name: 'Save' }).click()

    await expect(page).toHaveURL(`${WEB_CLIENT_URL}/items/widget-1`)
    await expect(page.getByRole('heading', { name: 'Widget' })).toBeVisible()
    // From the browser's user agent, through the BFF.
    await expect(
      page
        .getByRole('definition')
        .filter({ hasText: / · Chrome$/ })
        .first(),
    ).toBeVisible()
    await expectNoAccessibilityViolations(page)

    await page.getByRole('link', { name: 'Add another item' }).click()
    await fillInItem(page, {
      canonicalId: 'WIDGET-1',
      name: 'Another widget',
      rank: '3',
    })
    await page.getByRole('button', { name: 'Save' }).click()

    await expect(
      page.getByRole('textbox', { name: 'Canonical ID' }),
    ).toHaveAccessibleDescription(
      /Another item in your team has this canonical ID\./,
    )
    await expect(
      page.getByRole('textbox', { name: 'Rank' }),
    ).toHaveAccessibleDescription(/Another item in your team has this rank\./)
    await expectNoAccessibilityViolations(page)

    // Found by its canonical ID, ignoring case, when its URL is opened.
    await page.goto(`${WEB_CLIENT_URL}/items/WIDGET-1`)
    await expect(page.getByRole('heading', { name: 'Widget' })).toBeVisible()
  })
})

test.describe('saving a BusinessItem as a draft', () => {
  test('saves it with only a canonical ID, and marks it as a draft', async ({
    page,
    request,
  }) => {
    await signUp(page, request, 'Grace Hopper')
    await page.getByRole('link', { name: 'Add an item' }).click()

    await draftCheckbox(page).click()
    await page.getByRole('textbox', { name: 'Canonical ID' }).fill('sketch-1')
    await expectNoAccessibilityViolations(page)
    await page.getByRole('button', { name: 'Save' }).click()

    await expect(page).toHaveURL(`${WEB_CLIENT_URL}/items/sketch-1`)
    await expect(page.getByRole('heading', { name: 'sketch-1' })).toBeVisible()
    await expect(page.getByText('Draft', { exact: true })).toBeVisible()
    await expectNoAccessibilityViolations(page)
  })

  test('requires each empty field again once the draft flag is cleared', async ({
    page,
    request,
  }) => {
    await signUp(page, request, 'Katherine Johnson')
    await page.getByRole('link', { name: 'Add an item' }).click()
    await draftCheckbox(page).click()
    await page.getByRole('textbox', { name: 'Canonical ID' }).fill('sketch-2')

    await draftCheckbox(page).click()

    await expect(
      page.getByRole('textbox', { name: 'Name' }),
    ).toHaveAccessibleDescription(/Enter a name\./)
    await expect(
      page.getByRole('textbox', { name: 'Rank' }),
    ).toHaveAccessibleDescription(/Enter a rank\./)
    await expectNoAccessibilityViolations(page)
  })
})

// By its label, which is what a user presses, since React Aria hides the input itself.
function draftCheckbox(page: Page) {
  return page.getByText('Save as a draft', { exact: true })
}

async function fillInItem(
  page: Page,
  item: { canonicalId: string; name: string; rank: string },
): Promise<void> {
  await page
    .getByRole('textbox', { name: 'Canonical ID' })
    .fill(item.canonicalId)
  await page.getByRole('textbox', { name: 'Name' }).fill(item.name)
  await enterDateTime(page, 'Start', '111720260930A')
  await enterDateTime(page, 'End', '111720261130A')
  await page.getByRole('textbox', { name: 'Measure' }).fill('12.5')
  await page.getByRole('textbox', { name: 'Rank' }).fill(item.rank)
  await page.getByText('B', { exact: true }).click()
  await page.getByRole('textbox', { name: 'Notes (optional)' }).fill('Fragile.')
}

// Typed into each segment in turn, from the month, in the `en-US` locale's order, such
// as `111720260930A` for 11/17/2026, 9:30 AM.
async function enterDateTime(page: Page, label: string, keys: string) {
  await page
    .getByRole('spinbutton', { name: new RegExp(`^month, ${label}`) })
    .click()
  await page.keyboard.type(keys)
}
