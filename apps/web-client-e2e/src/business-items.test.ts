import { expect, type Page, test } from '@playwright/test'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import {
  chooseFromUserMenu,
  navigateTo,
  signIn,
  signUp,
} from './support/journeys.ts'
import { WEB_CLIENT_URL } from './support/system.ts'

/**
 * A new user adds a BusinessItem from the list, and sees it at its canonical ID, such as
 * `new`, which no page has, then adds another with the same canonical ID and rank, which
 * the API refuses, by each field, saves a draft with nothing, then two with one canonical
 * ID, which open among the drafts, by their IDs, edits one until it's finished, changing
 * its canonical ID, which moves it to that ID, finds their finished items by sorting and filtering the list, removes the filter by its tag, finds their
 * drafts in a list of their own, follows each page's back link to the list as they left
 * it, is asked before leaving
 * unsaved edits, resolves a conflict between two of their devices, and deletes an item,
 * undoes it, opens it in the trash, by its ID, gives its canonical ID and rank to
 * another, which refuses restoring it as it was, so restores it as a draft, and fixes
 * them to finish it. They add a subitem to an item, open it at its own page, under the
 * item's, and are refused its canonical ID and month for another of the item's subitems,
 * so give that one others, then find both on the item's page, by month. They edit a
 * subitem, are refused another's month for it, and resolve a conflict with another tab.
 * They save a subitem as a draft, with another's month, find it among the item's subitem
 * drafts, by its ID, and finish it, refused that month until they give it another. They
 * delete a subitem, undo it, delete it again, find it in the item's subitem trash, give
 * its month to another, which refuses restoring it as it was, so restore it as a draft.
 * They delete the item, find its subitems on its page in the trash, which can't be
 * changed there, and restore it, which brings them all back. Each test signs up as a new email, whose personal team has no items yet.
 */
test.describe('adding a BusinessItem', () => {
  test('saves it, shows it, and refuses its canonical ID and rank for another', async ({
    page,
    request,
  }) => {
    await signUp(page, request, 'Ada Lovelace')

    await startAddingItem(page)
    await expect(page).toHaveURL(`${WEB_CLIENT_URL}/business-items/~/new`)
    await expect(
      page.getByRole('heading', { name: 'Add a business item' }),
    ).toBeVisible()
    await expectNoAccessibilityViolations(page)
    await fillInItem(page, {
      canonicalId: 'widget-1',
      name: 'Widget',
      rank: '3',
    })
    await page.getByRole('button', { name: 'Save' }).click()

    await expect(page).toHaveURL(`${WEB_CLIENT_URL}/business-items/widget-1`)
    await expect(page.getByRole('heading', { name: 'Widget' })).toBeVisible()
    // From the browser's user agent, through the BFF.
    await expect(
      page
        .getByRole('definition')
        .filter({ hasText: / · Chrome$/ })
        .first(),
    ).toBeVisible()
    await expectNoAccessibilityViolations(page)

    await addAnotherItem(page)
    await fillInItem(page, {
      canonicalId: 'WIDGET-1',
      name: 'Another widget',
      rank: '3',
    })
    await page.getByRole('button', { name: 'Save' }).click()

    await expect(
      page.getByRole('textbox', { name: 'Canonical ID' }),
    ).toHaveAccessibleDescription(
      /Another finished business item in your team has this canonical ID\./,
    )
    await expect(
      page.getByRole('textbox', { name: 'Rank' }),
    ).toHaveAccessibleDescription(
      /Another finished business item in your team has this rank\./,
    )
    await expectNoAccessibilityViolations(page)

    // Found by its canonical ID, ignoring case, when its URL is opened.
    await page.goto(`${WEB_CLIENT_URL}/business-items/WIDGET-1`)
    await expect(page.getByRole('heading', { name: 'Widget' })).toBeVisible()
  })
})

test.describe('saving a BusinessItem as a draft', () => {
  test('saves it with nothing, or with another draft’s canonical ID, and marks each as a draft, among the drafts', async ({
    page,
    request,
  }) => {
    await signUp(page, request, 'Grace Hopper')
    await startAddingItem(page)

    await draftCheckbox(page).click()
    await expectNoAccessibilityViolations(page)
    await page.getByRole('button', { name: 'Save' }).click()

    await expect(page).toHaveURL(DRAFT_URL)
    await expect(
      page.getByRole('heading', { name: 'Untitled draft' }),
    ).toBeVisible()
    await expect(page.getByText('Draft', { exact: true })).toBeVisible()
    await expectNoAccessibilityViolations(page)
    const untitledUrl = page.url()

    // Two drafts may share a canonical ID, as neither is finished.
    for (const name of ['Sketch', 'Second sketch']) {
      await startAddingItem(page)
      await draftCheckbox(page).click()
      await page.getByRole('textbox', { name: 'Canonical ID' }).fill('sketch-1')
      await page.getByRole('textbox', { name: 'Name' }).fill(name)
      await page.getByRole('button', { name: 'Save' }).click()
      await expect(page.getByRole('heading', { name })).toBeVisible()
    }

    await followBackLink(page, 'Drafts')
    await expect(draftLinks(page)).toHaveText([
      'sketch-1',
      'sketch-1',
      'Untitled draft',
    ])
    await expectNoAccessibilityViolations(page)
    await draftLinks(page).last().click()
    await expect(page).toHaveURL(untitledUrl)

    // The list of business items has only finished ones.
    await navigateTo(page, 'Business items')
    await expect(
      page.getByText('You have no finished business items yet.'),
    ).toBeVisible()
    await page.goto(`${WEB_CLIENT_URL}/business-items/sketch-1`)
    await expect(
      page.getByRole('heading', { name: 'Business item not found' }),
    ).toBeVisible()
  })

  // The new item's page is under `~`, which no canonical ID can be.
  test('saves one whose canonical ID is new, and opens it at that ID', async ({
    page,
    request,
  }) => {
    await signUp(page, request, 'Mary Jackson')
    await startAddingItem(page)

    await fillInItem(page, {
      canonicalId: 'new',
      name: 'New widget',
      rank: '1',
    })
    await page.getByRole('button', { name: 'Save' }).click()

    await expect(page).toHaveURL(`${WEB_CLIENT_URL}/business-items/new`)
    await expect(
      page.getByRole('heading', { name: 'New widget' }),
    ).toBeVisible()

    await page.goto(`${WEB_CLIENT_URL}/business-items/~/new`)
    await expect(
      page.getByRole('heading', { name: 'Add a business item' }),
    ).toBeVisible()
  })

  test('requires each empty field again once the draft flag is cleared', async ({
    page,
    request,
  }) => {
    await signUp(page, request, 'Katherine Johnson')
    await startAddingItem(page)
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

test.describe('editing a BusinessItem', () => {
  test('saves the changes, again and again, and finishes a draft, changing its canonical ID, which moves it to that ID', async ({
    page,
    request,
  }) => {
    await signUp(page, request, 'Dorothy Vaughan')
    await startAddingItem(page)
    await draftCheckbox(page).click()
    await page.getByRole('textbox', { name: 'Canonical ID' }).fill('sketch-1')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('heading', { name: 'sketch-1' })).toBeVisible()

    await page.getByRole('button', { name: 'Edit' }).click()
    await expect(
      page.getByRole('heading', { name: 'Edit sketch-1' }),
    ).toBeVisible()
    await expectNoAccessibilityViolations(page)
    await page.getByRole('textbox', { name: 'Name' }).fill('Sketch')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('heading', { name: 'Sketch' })).toBeVisible()
    await expect(page.getByText('Your changes are saved.')).toBeVisible()
    await expect(page).toHaveURL(DRAFT_URL)
    await expectNoAccessibilityViolations(page)

    // Over the version that it just saved.
    await page.getByRole('button', { name: 'Edit' }).click()
    await draftCheckbox(page).click()
    await fillInItem(page, {
      canonicalId: 'widget-1',
      name: 'Finished widget',
      rank: '5',
    })
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(
      page.getByRole('heading', { name: 'Finished widget' }),
    ).toBeVisible()
    await expect(page.getByText('Draft', { exact: true })).toBeHidden()
    await expect(page).toHaveURL(`${WEB_CLIENT_URL}/business-items/widget-1`)

    await expect(
      page.getByRole('alertdialog').getByText('Your changes are saved.'),
    ).toBeVisible()

    await page.reload()
    await expect(
      page.getByRole('heading', { name: 'Finished widget' }),
    ).toBeVisible()
    await expect(
      page.getByRole('definition').filter({ hasText: '12.5' }),
    ).toBeVisible()

    // Once it's finished, its canonical ID can't be changed.
    await page.getByRole('button', { name: 'Edit' }).click()
    await expect(
      page.getByRole('textbox', { name: 'Canonical ID' }),
    ).toBeHidden()
    await page.getByRole('button', { name: 'Cancel' }).click()
  })
})

test.describe('leaving unsaved edits', () => {
  test('asks first, within the web client, staying or leaving as the user chooses', async ({
    page,
    request,
  }) => {
    await signUp(page, request, 'Mary Jackson')
    await startAddingItem(page)
    await page.getByRole('textbox', { name: 'Canonical ID' }).fill('widget-1')
    const dialog = leaveDialog(page)

    await followBackLink(page, 'Business items')
    await expect(dialog).toBeVisible()
    await expect(
      dialog.getByRole('button', { name: 'Keep editing' }),
    ).toBeFocused()
    await expectNoAccessibilityViolations(page)
    await dialog.getByRole('button', { name: 'Keep editing' }).click()
    await expect(dialog).toBeHidden()

    await navigateTo(page, 'Home')
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(page).toHaveURL(`${WEB_CLIENT_URL}/business-items/~/new`)
    await expect(
      page.getByRole('textbox', { name: 'Canonical ID' }),
    ).toHaveValue('widget-1')

    await page.goBack()
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Leave' }).click()
    await expect(page).toHaveURL(`${WEB_CLIENT_URL}/business-items`)
    await expect(itemLinks(page)).toHaveCount(0)
  })

  test('gets the browser’s own prompt on reloading or signing out, and never without edits', async ({
    page,
    request,
  }) => {
    await signUp(page, request, 'Christine Darden')
    await startAddingItem(page)
    await draftCheckbox(page).click()
    await page.getByRole('textbox', { name: 'Canonical ID' }).fill('sketch-1')
    // Saving doesn't ask.
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('heading', { name: 'sketch-1' })).toBeVisible()
    await page.getByRole('button', { name: 'Edit' }).click()
    await page.getByRole('textbox', { name: 'Name' }).fill('Sketch')

    // The browser's prompt blocks the script that reloads until it's answered, here
    // by staying.
    const prompts = answerPrompts(page, 'stay')
    await page.evaluate(() => {
      window.location.reload()
    })
    expect(prompts).toEqual(['beforeunload'])
    await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue(
      'Sketch',
    )

    // Neither cancelling nor reloading without edits asks.
    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.getByRole('button', { name: 'Edit' }).click()
    await page.reload()
    await expect(page.getByRole('heading', { name: 'sketch-1' })).toBeVisible()
    expect(prompts).toEqual(['beforeunload'])

    await page.getByRole('button', { name: 'Edit' }).click()
    await page.getByRole('textbox', { name: 'Name' }).fill('Sketch')
    page.removeAllListeners('dialog')
    const leaving = answerPrompts(page, 'leave')
    await chooseFromUserMenu(page, 'Christine Darden', 'Sign out')
    await expect(
      page.getByRole('heading', { name: 'You’re signed out' }),
    ).toBeVisible()
    expect(leaving).toEqual(['beforeunload'])
  })
})

// The web client's own, which asks before leaving unsaved edits within it.
function leaveDialog(page: Page) {
  return page.getByRole('alertdialog', { name: 'Leave without saving?' })
}

/**
 * Answers each of the browser's own prompts, such as before leaving a page with unsaved
 * edits, by staying or by leaving, and returns their types, as they come.
 */
function answerPrompts(page: Page, answer: 'stay' | 'leave'): string[] {
  const types: string[] = []
  page.on('dialog', (dialog) => {
    types.push(dialog.type())
    void (answer === 'stay' ? dialog.dismiss() : dialog.accept())
  })
  return types
}

// Safari on an iPhone, which the API labels "iPhone · Safari".
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

test.describe('resolving an edit conflict', () => {
  test('says where the item changed, then reloads it, or overwrites it', async ({
    page,
    browser,
    request,
  }) => {
    const email = await signUp(page, request, 'Annie Easley')
    await startAddingItem(page)
    await draftCheckbox(page).click()
    await page.getByRole('textbox', { name: 'Canonical ID' }).fill('sketch-1')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('heading', { name: 'sketch-1' })).toBeVisible()
    const draftUrl = page.url()

    // The same user's phone, signed in as them in a browser of its own, which, as a new
    // context, doesn't take the project's options.
    const phoneContext = await browser.newContext({
      userAgent: IPHONE_SAFARI,
      ignoreHTTPSErrors: true,
    })
    const phone = await phoneContext.newPage()
    await signIn(phone, request, email, 2)
    await phone.goto(draftUrl)

    await test.step('reloads the newer version, listing the unsaved edits', async () => {
      await page.getByRole('button', { name: 'Edit' }).click()
      await saveName(phone, 'From the phone')

      await page.getByRole('textbox', { name: 'Name' }).fill('From the laptop')
      await page.getByRole('button', { name: 'Save' }).click()
      await expect(page.getByRole('alert')).toContainText(
        'This business item was changed on iPhone · Safari at ',
      )
      await expect(page.getByRole('alert')).toBeFocused()
      await expectNoAccessibilityViolations(page)

      await page.getByRole('button', { name: 'Reload' }).click()
      await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue(
        'From the phone',
      )
      await expect(
        page.getByRole('region', { name: 'Your unsaved edits' }),
      ).toContainText('From the laptop')
      await expectNoAccessibilityViolations(page)

      await page.getByRole('textbox', { name: 'Name' }).fill('From the laptop')
      await page.getByRole('button', { name: 'Save' }).click()
      await expect(
        page.getByRole('heading', { name: 'From the laptop' }),
      ).toBeVisible()
    })

    await test.step('overwrites the newer version', async () => {
      await page.getByRole('button', { name: 'Edit' }).click()
      await phone.reload()
      await saveName(phone, 'Again from the phone')

      await page
        .getByRole('textbox', { name: 'Name' })
        .fill('Again from the laptop')
      await page.getByRole('button', { name: 'Save' }).click()
      await page.getByRole('button', { name: 'Overwrite' }).click()
      await expect(
        page.getByRole('heading', { name: 'Again from the laptop' }),
      ).toBeVisible()
      await expect(page.getByText('Your changes are saved.')).toBeVisible()

      await phone.reload()
      await expect(
        phone.getByRole('heading', { name: 'Again from the laptop' }),
      ).toBeVisible()
    })

    await phoneContext.close()
  })
})

test.describe('finding BusinessItems', () => {
  test('lists the finished ones, sorts and filters them, and keeps the view on reload, and lists the drafts apart', async ({
    page,
    request,
  }) => {
    await signUp(page, request, 'Mary Jackson')

    await navigateTo(page, 'Business items')
    await expect(
      page.getByText('You have no finished business items yet.'),
    ).toBeVisible()
    await expectNoAccessibilityViolations(page)

    await page.getByRole('link', { name: 'Add a business item' }).click()
    await fillInItem(page, {
      canonicalId: 'widget-1',
      name: 'Alpha widget',
      rank: '1',
      tier: 'A',
    })
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(
      page.getByRole('heading', { name: 'Alpha widget' }),
    ).toBeVisible()
    await addAnotherItem(page)
    await fillInItem(page, {
      canonicalId: 'widget-2',
      name: 'Beta widget',
      rank: '2',
    })
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(
      page.getByRole('heading', { name: 'Beta widget' }),
    ).toBeVisible()
    await addAnotherItem(page)
    await draftCheckbox(page).click()
    await page.getByRole('textbox', { name: 'Canonical ID' }).fill('sketch-1')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('heading', { name: 'sketch-1' })).toBeVisible()

    await navigateTo(page, 'Business items')
    await expect(itemLinks(page)).toHaveText(['widget-1', 'widget-2'])
    await expectNoAccessibilityViolations(page)

    const name = page.getByRole('columnheader', { name: 'Name' })
    await name.click()
    await expect(name).toHaveAttribute('aria-sort', 'ascending')
    await name.click()
    await expect(name).toHaveAttribute('aria-sort', 'descending')
    await expect(itemLinks(page)).toHaveText(['widget-2', 'widget-1'])

    await page.getByRole('button', { name: /^Filters/ }).click()
    await page
      .getByRole('radiogroup', { name: 'Tier' })
      .getByText('B', { exact: true })
      .click()
    await page.getByRole('button', { name: 'Apply and close' }).click()
    await expect(itemLinks(page)).toHaveText(['widget-2'])
    await expect(
      page.getByRole('button', { name: /^Filters/ }),
    ).toHaveAttribute('aria-expanded', 'false')
    await expect(page).toHaveURL(
      `${WEB_CLIENT_URL}/business-items?sort=-name&tier=B`,
    )

    // The filters start collapsed, with a tag for the one that applies.
    await page.reload()
    await expect(itemLinks(page)).toHaveText(['widget-2'])
    await expect(
      page.getByRole('grid', { name: 'Applied filters' }).getByRole('row'),
    ).toHaveText(['Tier: B'])
    await expectNoAccessibilityViolations(page)

    // Anywhere in its row opens it.
    await page
      .getByRole('grid', { name: 'Business items' })
      .getByRole('gridcell', { name: 'Beta widget' })
      .click()
    await expect(
      page.getByRole('heading', { name: 'Beta widget' }),
    ).toBeVisible()

    // Back to the list as it was left, from the item's page.
    await followBackLink(page, 'Business items')
    await expect(page).toHaveURL(
      `${WEB_CLIENT_URL}/business-items?sort=-name&tier=B`,
    )
    await expect(itemLinks(page)).toHaveText(['widget-2'])

    // Its tag removes the filter, keeping the sort.
    await page.getByRole('button', { name: 'Remove Tier: B' }).click()
    await expect(page).toHaveURL(`${WEB_CLIENT_URL}/business-items?sort=-name`)
    await expect(itemLinks(page)).toHaveText(['widget-2', 'widget-1'])

    // A column shown stays shown on reload, until the table is reset.
    const added = page.getByRole('columnheader', { name: 'Added' })
    await expect(added).toHaveCount(0)
    await page.getByRole('button', { name: 'Columns' }).click()
    await page.getByRole('menuitemcheckbox', { name: 'Added' }).click()
    await page.keyboard.press('Escape')
    await expect(added).toBeVisible()
    await page.reload()
    await expect(added).toBeVisible()
    await expectNoAccessibilityViolations(page)
    await page.getByRole('button', { name: 'Reset table' }).click()
    await expect(added).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Reset table' })).toHaveCount(
      0,
    )
    await expect(page).toHaveURL(`${WEB_CLIENT_URL}/business-items?sort=-name`)

    // The drafts, beside the trash.
    await page.getByRole('main').getByRole('link', { name: 'Drafts' }).click()
    await expect(draftLinks(page)).toHaveText(['sketch-1'])
    await draftLinks(page).first().click()
    await expect(page).toHaveURL(DRAFT_URL)
    await expect(page.getByRole('heading', { name: 'sketch-1' })).toBeVisible()
  })
})

test.describe('trashing a BusinessItem', () => {
  test('deletes it, undoes it, deletes it again, opens it in the trash, frees its canonical ID and rank for another, and restores it as a draft, to fix them', async ({
    page,
    request,
  }) => {
    await signUp(page, request, 'Katherine Johnson')
    await startAddingItem(page)
    await fillInItem(page, {
      canonicalId: 'widget-1',
      name: 'Widget',
      rank: '3',
    })
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('heading', { name: 'Widget' })).toBeVisible()

    // Without asking first, since the toast undoes it.
    await page.getByRole('button', { name: 'Delete' }).click()

    await expect(page).toHaveURL(`${WEB_CLIENT_URL}/business-items`)
    const toast = page.getByRole('alertdialog')
    await expect(toast.getByText('Moved widget-1 to the trash.')).toBeVisible()
    await expect(
      page.getByText('You have no finished business items yet.'),
    ).toBeVisible()
    await expectNoAccessibilityViolations(page)

    await toast.getByRole('button', { name: 'Undo' }).click()

    await expect(
      page.getByRole('alertdialog').getByText('Restored widget-1.'),
    ).toBeVisible()
    await expect(itemLinks(page)).toHaveText(['widget-1'])

    await itemLinks(page).first().click()
    await page.getByRole('button', { name: 'Delete' }).click()
    await expect(page).toHaveURL(`${WEB_CLIENT_URL}/business-items`)
    await page.getByRole('link', { name: 'Trash' }).click()

    await expect(page).toHaveURL(`${WEB_CLIENT_URL}/business-items/~/trash`)
    const trash = page.getByRole('grid', { name: 'Trash' })
    await expect(trash.getByRole('link')).toHaveText(['widget-1'])
    await expectNoAccessibilityViolations(page)

    // Its canonical ID is no longer its page, which offers the trash.
    await page.goto(`${WEB_CLIENT_URL}/business-items/widget-1`)
    await expect(
      page.getByRole('heading', { name: 'Business item not found' }),
    ).toBeVisible()
    await page.getByRole('link', { name: 'trash', exact: true }).click()
    await trash.getByRole('link', { name: 'widget-1' }).click()

    // Its page in the trash, by its ID, shows it as it is, but it can't be edited.
    await expect(page).toHaveURL(
      new RegExp(`^${WEB_CLIENT_URL}/business-items/~/trash/[0-9a-f-]{36}$`),
    )
    const trashedPage = page.url()
    await expect(page.getByText(/^In the trash since /)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0)
    await expectNoAccessibilityViolations(page)

    // The trash holds no unique values, so another item takes its canonical ID and rank.
    await page.goto(`${WEB_CLIENT_URL}/business-items/~/new`)
    await fillInItem(page, {
      canonicalId: 'WIDGET-1',
      name: 'Another widget',
      rank: '3',
    })
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(
      page.getByRole('heading', { name: 'Another widget' }),
    ).toBeVisible()

    // Which refuses restoring it, as it was, so it comes back as a draft instead.
    await page.goto(trashedPage)
    await page.getByRole('button', { name: 'Restore' }).click()
    await expect(page.getByRole('alert')).toHaveText(
      'This business item’s canonical ID and rank are taken, so it can’t be restored as it was.',
    )
    await expect(page).toHaveURL(trashedPage)
    await expectNoAccessibilityViolations(page)
    await page.getByRole('button', { name: 'Restore as a draft' }).click()

    await expect(page).toHaveURL(DRAFT_URL)
    await expect(
      page.getByRole('alertdialog').getByText('Restored widget-1 as a draft.'),
    ).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Widget' })).toBeVisible()
    await expect(page.getByText('Draft', { exact: true })).toBeVisible()
    await expectNoAccessibilityViolations(page)

    // Then it's finished, with a canonical ID and a rank of its own.
    await page.getByRole('button', { name: 'Edit' }).click()
    await draftCheckbox(page).click()
    await fillInItem(page, {
      canonicalId: 'widget-2',
      name: 'Widget',
      rank: '4',
    })
    await page.getByRole('button', { name: 'Save' }).click()

    await expect(page).toHaveURL(`${WEB_CLIENT_URL}/business-items/widget-2`)
    await expect(page.getByText('Draft', { exact: true })).toBeHidden()
    await followBackLink(page, 'Business items')
    await expect(itemLinks(page)).toHaveText(['WIDGET-1', 'widget-2'])
  })
})

test.describe('adding a subitem', () => {
  test('saves it under its business item, shows it, refuses its canonical ID and month for another of the item’s, lists each on the item’s page, by month, edits it, saves one as a draft, and trashes and restores one', async ({
    page,
    request,
  }) => {
    await signUp(page, request, 'Katherine Johnson')
    await startAddingItem(page)
    await fillInItem(page, {
      canonicalId: 'widget-1',
      name: 'Widget',
      rank: '3',
    })
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('heading', { name: 'Widget' })).toBeVisible()

    await page.getByRole('link', { name: 'Add a subitem' }).click()
    await expect(page).toHaveURL(
      `${WEB_CLIENT_URL}/business-items/widget-1/subitems/~/new`,
    )
    await expect(
      page.getByRole('heading', { name: 'Add a subitem' }),
    ).toBeVisible()
    await expectNoAccessibilityViolations(page)
    await fillInSubitem(page)
    await page.getByRole('button', { name: 'Save' }).click()

    await expect(page).toHaveURL(
      `${WEB_CLIENT_URL}/business-items/widget-1/subitems/march-delivery`,
    )
    await expect(
      page.getByRole('heading', { name: 'March delivery' }),
    ).toBeVisible()
    await expect(page.getByText('March 2027', { exact: true })).toBeVisible()
    await expectNoAccessibilityViolations(page)

    // Back to its business item, to add another with its canonical ID and month.
    await followBackLink(page, 'Widget')
    await expect(page).toHaveURL(`${WEB_CLIENT_URL}/business-items/widget-1`)
    await page.getByRole('link', { name: 'Add a subitem' }).click()
    await fillInSubitem(page)
    await page.getByRole('button', { name: 'Save' }).click()

    await expect(
      page.getByRole('textbox', { name: 'Canonical ID' }),
    ).toHaveAccessibleDescription(
      /Another subitem of this business item has this canonical ID\./,
    )
    await expect(
      page.getByText('Another subitem of this business item has this month.', {
        exact: true,
      }),
    ).toBeVisible()
    await expectNoAccessibilityViolations(page)

    // Another canonical ID and month, which no other subitem of the item has.
    await page
      .getByRole('textbox', { name: 'Canonical ID' })
      .fill('january-delivery')
    await chooseMonth(page, 'January')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page).toHaveURL(
      `${WEB_CLIENT_URL}/business-items/widget-1/subitems/january-delivery`,
    )

    // Each is listed on the item's page, by month, linked to its own.
    await followBackLink(page, 'Widget')
    const subitems = page.getByRole('grid', { name: 'Subitems' })
    await expect(subitems.getByRole('rowheader')).toHaveText([
      'january-delivery',
      'march-delivery',
    ])
    await expect(
      subitems.getByRole('row', { name: /^march-delivery/ }),
    ).toContainText('March 2027')
    await expectNoAccessibilityViolations(page)
    await subitems.getByRole('link', { name: 'march-delivery' }).click()
    await expect(page).toHaveURL(
      `${WEB_CLIENT_URL}/business-items/widget-1/subitems/march-delivery`,
    )

    // Found by its canonical ID, ignoring case, when its URL is opened.
    await page.goto(
      `${WEB_CLIENT_URL}/business-items/widget-1/subitems/MARCH-DELIVERY`,
    )
    await expect(
      page.getByRole('heading', { name: 'March delivery' }),
    ).toBeVisible()

    await test.step('edits it, refusing another subitem’s month', async () => {
      await page.getByRole('button', { name: 'Edit' }).click()
      await expect(
        page.getByRole('heading', { name: 'Edit march-delivery' }),
      ).toBeVisible()
      await expect(
        page.getByRole('textbox', { name: 'Canonical ID' }),
      ).toHaveCount(0)
      await chooseMonth(page, 'January')
      await page.getByRole('button', { name: 'Save' }).click()
      await expect(
        page.getByText(
          'Another subitem of this business item has this month.',
          { exact: true },
        ),
      ).toBeVisible()

      await page.getByRole('textbox', { name: 'Name' }).fill('April delivery')
      await chooseMonth(page, 'April')
      await page.getByRole('button', { name: 'Save' }).click()
      await expect(
        page.getByRole('heading', { name: 'April delivery' }),
      ).toBeVisible()
      await expect(page.getByText('Your changes are saved.')).toBeVisible()
      await expect(page.getByText('April 2027', { exact: true })).toBeVisible()
      await expectNoAccessibilityViolations(page)
    })

    await test.step('resolves a conflict with another tab, by overwriting', async () => {
      const otherTab = await page.context().newPage()
      await otherTab.goto(page.url())
      await page.getByRole('button', { name: 'Edit' }).click()
      await otherTab.getByRole('button', { name: 'Edit' }).click()
      await otherTab
        .getByRole('textbox', { name: 'Name' })
        .fill('From the other tab')
      await otherTab.getByRole('button', { name: 'Save' }).click()
      await expect(
        otherTab.getByRole('heading', { name: 'From the other tab' }),
      ).toBeVisible()

      await page.getByRole('textbox', { name: 'Name' }).fill('From this tab')
      await page.getByRole('button', { name: 'Save' }).click()
      await expect(page.getByRole('alert')).toContainText(
        'This subitem was changed ',
      )
      await expectNoAccessibilityViolations(page)
      await page.getByRole('button', { name: 'Overwrite' }).click()
      await expect(
        page.getByRole('heading', { name: 'From this tab' }),
      ).toBeVisible()

      await otherTab.reload()
      await expect(
        otherTab.getByRole('heading', { name: 'From this tab' }),
      ).toBeVisible()
      await otherTab.close()
    })

    await test.step('saves one as a draft, with another’s month, and finishes it', async () => {
      await followBackLink(page, 'Widget')
      await page.getByRole('link', { name: 'Add a subitem' }).click()
      await draftCheckbox(page).click()
      await page.getByRole('textbox', { name: 'Name' }).fill('Sketch')
      await chooseMonth(page, 'January')
      await page.getByRole('textbox', { name: 'Year' }).fill('2027')
      await page.getByRole('button', { name: 'Save' }).click()

      await expect(page).toHaveURL(SUBITEM_DRAFT_URL)
      await expect(page.getByRole('heading', { name: 'Sketch' })).toBeVisible()
      await expect(page.getByText('Draft', { exact: true })).toBeVisible()
      await expectNoAccessibilityViolations(page)
      const draftUrl = page.url()

      // Among the item's subitem drafts, though not among its finished subitems.
      await followBackLink(page, 'Subitem drafts')
      await expect(page).toHaveURL(
        `${WEB_CLIENT_URL}/business-items/widget-1/subitems/~/drafts`,
      )
      const drafts = page.getByRole('grid', { name: 'Subitem drafts' })
      await expect(drafts.getByRole('rowheader')).toHaveText(['Untitled draft'])
      await expectNoAccessibilityViolations(page)
      await drafts.getByRole('link', { name: 'Untitled draft' }).click()
      await expect(page).toHaveURL(draftUrl)

      // Finishing it refuses the month that a finished subitem has.
      await page.getByRole('button', { name: 'Edit' }).click()
      await draftCheckbox(page).click()
      await page.getByRole('textbox', { name: 'Canonical ID' }).fill('sketch')
      await page.getByRole('button', { name: 'Save' }).click()
      await expect(
        page.getByText(
          'Another subitem of this business item has this month.',
          { exact: true },
        ),
      ).toBeVisible()
      await chooseMonth(page, 'February')
      await page.getByRole('button', { name: 'Save' }).click()

      await expect(page).toHaveURL(
        `${WEB_CLIENT_URL}/business-items/widget-1/subitems/sketch`,
      )
      await expect(page.getByRole('heading', { name: 'Sketch' })).toBeVisible()
      await expect(page.getByText('Draft', { exact: true })).toBeHidden()
      await followBackLink(page, 'Widget')
      await expect(
        page.getByRole('grid', { name: 'Subitems' }).getByRole('rowheader'),
      ).toHaveText(['january-delivery', 'sketch', 'march-delivery'])
    })

    await test.step('deletes one, undoes it, deletes it again, gives its month to another, and restores it as a draft', async () => {
      const subitems = page.getByRole('grid', { name: 'Subitems' })
      await subitems.getByRole('link', { name: 'sketch' }).click()

      // Without asking first, since the toast undoes it.
      await page.getByRole('button', { name: 'Delete' }).click()

      await expect(page).toHaveURL(`${WEB_CLIENT_URL}/business-items/widget-1`)
      const toast = page.getByRole('alertdialog')
      await expect(toast.getByText('Moved sketch to the trash.')).toBeVisible()
      await expect(subitems.getByRole('rowheader')).toHaveText([
        'january-delivery',
        'march-delivery',
      ])
      await expectNoAccessibilityViolations(page)

      await toast.getByRole('button', { name: 'Undo' }).click()

      await expect(
        page.getByRole('alertdialog').getByText('Restored sketch.'),
      ).toBeVisible()
      await expect(subitems.getByRole('rowheader')).toHaveText([
        'january-delivery',
        'sketch',
        'march-delivery',
      ])

      await subitems.getByRole('link', { name: 'sketch' }).click()
      await page.getByRole('button', { name: 'Delete' }).click()
      await expect(page).toHaveURL(`${WEB_CLIENT_URL}/business-items/widget-1`)
      await page
        .getByRole('region', { name: 'Subitems' })
        .getByRole('link', { name: 'Trash' })
        .click()

      await expect(page).toHaveURL(
        `${WEB_CLIENT_URL}/business-items/widget-1/subitems/~/trash`,
      )
      const trash = page.getByRole('grid', { name: 'Subitem trash' })
      await expect(trash.getByRole('rowheader')).toHaveText(['sketch'])
      await expectNoAccessibilityViolations(page)
      await trash.getByRole('link', { name: 'sketch' }).click()

      // Its page in the trash, by its ID, shows it as it is, but it can't be edited.
      await expect(page).toHaveURL(
        new RegExp(
          `^${WEB_CLIENT_URL}/business-items/widget-1/subitems/~/trash/[0-9a-f-]{36}$`,
        ),
      )
      const trashedPage = page.url()
      await expect(page.getByText(/^In the trash since /)).toBeVisible()
      await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0)
      await expectNoAccessibilityViolations(page)

      // The trash holds no unique values, so another subitem takes its month.
      await page.goto(
        `${WEB_CLIENT_URL}/business-items/widget-1/subitems/~/new`,
      )
      await page
        .getByRole('textbox', { name: 'Canonical ID' })
        .fill('february-delivery')
      await page
        .getByRole('textbox', { name: 'Name' })
        .fill('February delivery')
      await chooseMonth(page, 'February')
      await page.getByRole('textbox', { name: 'Year' }).fill('2027')
      await page.getByRole('button', { name: 'Save' }).click()
      await expect(
        page.getByRole('heading', { name: 'February delivery' }),
      ).toBeVisible()

      // Which refuses restoring it, as it was, so it comes back as a draft instead.
      await page.goto(trashedPage)
      await page.getByRole('button', { name: 'Restore' }).click()
      await expect(page.getByRole('alert')).toHaveText(
        'Another subitem of this business item has this one’s month, so it can’t be restored as it was.',
      )
      await expect(page).toHaveURL(trashedPage)
      await expectNoAccessibilityViolations(page)
      await page.getByRole('button', { name: 'Restore as a draft' }).click()

      await expect(page).toHaveURL(SUBITEM_DRAFT_URL)
      await expect(
        page.getByRole('alertdialog').getByText('Restored sketch as a draft.'),
      ).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Sketch' })).toBeVisible()
      await expect(page.getByText('Draft', { exact: true })).toBeVisible()
      await expectNoAccessibilityViolations(page)
    })

    await test.step('trashes the business item, which keeps its subitems as they are, read-only, and restores it, with them', async () => {
      await page.goto(`${WEB_CLIENT_URL}/business-items/widget-1`)
      await page.getByRole('button', { name: 'Delete' }).click()
      await expect(page).toHaveURL(`${WEB_CLIENT_URL}/business-items`)
      await page.getByRole('link', { name: 'Trash' }).click()
      await page
        .getByRole('grid', { name: 'Trash' })
        .getByRole('link', { name: 'widget-1' })
        .click()

      // Its page in the trash lists them, but takes no new one.
      await expect(page.getByText(/^In the trash since /)).toBeVisible()
      const subitems = page.getByRole('grid', { name: 'Subitems' })
      await expect(subitems.getByRole('rowheader')).toHaveText([
        'january-delivery',
        'february-delivery',
        'march-delivery',
      ])
      await expect(
        page.getByRole('link', { name: 'Add a subitem' }),
      ).toHaveCount(0)
      await expectNoAccessibilityViolations(page)

      // Each opens under its address in the trash, and can't be changed there.
      await subitems.getByRole('link', { name: 'march-delivery' }).click()
      await expect(page).toHaveURL(
        new RegExp(
          `^${WEB_CLIENT_URL}/business-items/~/trash/[0-9a-f-]{36}/subitems/march-delivery$`,
        ),
      )
      await expect(
        page.getByText(
          'Its business item is in the trash, so it can’t be changed. Restore the business item first.',
        ),
      ).toBeVisible()
      await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0)
      await expectNoAccessibilityViolations(page)

      await followBackLink(page, 'Widget')
      await page.getByRole('button', { name: 'Restore' }).click()

      await expect(page).toHaveURL(`${WEB_CLIENT_URL}/business-items/widget-1`)
      await expect(
        page.getByRole('alertdialog').getByText('Restored widget-1.'),
      ).toBeVisible()
      await expect(subitems.getByRole('rowheader')).toHaveText([
        'january-delivery',
        'february-delivery',
        'march-delivery',
      ])
      // The draft that was restored as one, before, is still one.
      await page
        .getByRole('region', { name: 'Subitems' })
        .getByRole('link', { name: 'Drafts' })
        .click()
      await expect(
        page
          .getByRole('grid', { name: 'Subitem drafts' })
          .getByRole('rowheader'),
      ).toHaveText(['sketch'])
    })
  })
})

// Edits the item that the page shows, saving only its name.
async function saveName(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Edit' }).click()
  await page.getByRole('textbox', { name: 'Name' }).fill(name)
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()
}

// Each item's link, in the list's order.
function itemLinks(page: Page) {
  return page.getByRole('grid', { name: 'Business items' }).getByRole('link')
}

// Each draft's link, in the drafts' order.
function draftLinks(page: Page) {
  return page.getByRole('grid', { name: 'Drafts' }).getByRole('link')
}

// A draft's page, by its ID, which the API generates.
const DRAFT_URL = new RegExp(
  `^${WEB_CLIENT_URL}/business-items/~/drafts/[0-9a-f-]{36}$`,
)

// A subitem draft's page, under its business item's, by its ID, which the API generates.
const SUBITEM_DRAFT_URL = new RegExp(
  `^${WEB_CLIENT_URL}/business-items/widget-1/subitems/~/drafts/[0-9a-f-]{36}$`,
)

// Back to the page above this one, through the link above its heading, rather than the
// navigation's link of the same name, or, on a draft's or a trashed item's page, its
// subitems' Drafts or Trash link, which comes after it.
async function followBackLink(page: Page, name: string): Promise<void> {
  await page
    .getByRole('main')
    .getByRole('link', { name, exact: true })
    .first()
    .click()
}

// From an item's page, back to the list, and its button.
async function addAnotherItem(page: Page): Promise<void> {
  await followBackLink(page, 'Business items')
  await page.getByRole('link', { name: 'Add a business item' }).click()
}

// By its label, which is what a user presses, since React Aria hides the input itself.
// From anywhere in the app shell, through the navigation and the list's button.
async function startAddingItem(page: Page): Promise<void> {
  await navigateTo(page, 'Business items')
  await page.getByRole('link', { name: 'Add a business item' }).click()
}

function draftCheckbox(page: Page) {
  return page.getByText('Save as a draft', { exact: true })
}

async function fillInItem(
  page: Page,
  item: { canonicalId: string; name: string; rank: string; tier?: string },
): Promise<void> {
  await page
    .getByRole('textbox', { name: 'Canonical ID' })
    .fill(item.canonicalId)
  await fillInFields(page, item)
}

// Every field but the canonical ID, which a finished item can't change.
async function fillInFields(
  page: Page,
  item: { name: string; rank: string; tier?: string },
): Promise<void> {
  await page.getByRole('textbox', { name: 'Name' }).fill(item.name)
  await enterDateTime(page, 'Start', '111720260930A')
  await enterDateTime(page, 'End', '111720261130A')
  await page.getByRole('textbox', { name: 'Measure' }).fill('12.5')
  await page.getByRole('textbox', { name: 'Rank' }).fill(item.rank)
  await page.getByText(item.tier ?? 'B', { exact: true }).click()
  await page.getByRole('textbox', { name: 'Notes (optional)' }).fill('Fragile.')
}

// A subitem for March 2027, whose month of the year is chosen from its list.
async function fillInSubitem(page: Page): Promise<void> {
  await page
    .getByRole('textbox', { name: 'Canonical ID' })
    .fill('march-delivery')
  await page.getByRole('textbox', { name: 'Name' }).fill('March delivery')
  await chooseMonth(page, 'March')
  await page.getByRole('textbox', { name: 'Year' }).fill('2027')
}

// Chooses a subitem's month of the year from its list.
async function chooseMonth(page: Page, month: string): Promise<void> {
  await page.getByRole('button', { name: /Month/ }).click()
  await page.getByRole('option', { name: month }).click()
}

// Typed into each segment in turn, from the month, in the `en-US` locale's order, such
// as `111720260930A` for 11/17/2026, 9:30 AM.
async function enterDateTime(page: Page, label: string, keys: string) {
  await page
    .getByRole('spinbutton', { name: new RegExp(`^month, ${label}`) })
    .click()
  await page.keyboard.type(keys)
}
