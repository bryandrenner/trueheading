import { expectNoAccessibilityViolations } from '@workspace/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { renderRoute } from './support/render-route.tsx'
import {
  labelsMarkedRequired,
  requiredFieldsNote,
} from './support/required-marks.ts'
import {
  ANTIFORGERY_TOKEN,
  businessItems,
  ITEM,
  problem,
  requestsTo,
  stubApi,
} from './support/stub-api.ts'

type Screen = Awaited<ReturnType<typeof renderRoute>>['screen']

// Stands in for the API, which answers a save with `answer`.
function stubSaving(
  answer: () => Response | Promise<Response> = () =>
    Response.json(ITEM, { status: 201 }),
) {
  return stubApi({
    'POST /api/business-items': answer,
    'GET /api/business-items': () => businessItems(ITEM),
  })
}

describe('adding a BusinessItem', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('is offered on the list', async () => {
    stubApi({ 'GET /api/business-items': () => businessItems() })
    const { screen, router } = await renderRoute('/business-items')

    await screen.getByRole('link', { name: 'Add a business item' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'Add a business item' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/business-items/~/new')
  })

  it('asks for each field, of which only the notes are optional', async () => {
    stubSaving()
    const { screen } = await renderRoute('/business-items/~/new')

    for (const name of ['Canonical ID', 'Name', 'Measure', 'Rank']) {
      await expect.element(screen.getByRole('textbox', { name })).toBeRequired()
    }
    await expect
      .element(screen.getByRole('textbox', { name: 'Notes (optional)' }))
      .not.toBeRequired()
    for (const label of ['Start', 'End']) {
      await expect
        .element(
          screen.getByRole('spinbutton', {
            name: new RegExp(`^month, ${label}`),
          }),
        )
        .toBeVisible()
    }
    await expect
      .element(screen.getByRole('radiogroup', { name: 'Tier' }))
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
  })

  it('marks each required field with an asterisk, which a note explains, until it’s a draft', async () => {
    stubSaving()
    const { screen } = await renderRoute('/business-items/~/new')
    const required = [
      'Canonical ID',
      'Name',
      'Start',
      'End',
      'Measure',
      'Rank',
      'Tier',
    ]

    await expect
      .poll(() => requiredFieldsNote(screen.container))
      .toBe('* Required fields')
    expect(labelsMarkedRequired(screen.container)).toEqual(required)

    await toggleDraft(screen)

    await expect
      .poll(() => requiredFieldsNote(screen.container))
      .toBeUndefined()
    expect(labelsMarkedRequired(screen.container)).toEqual([])

    await toggleDraft(screen)

    await expect
      .poll(() => requiredFieldsNote(screen.container))
      .toBe('* Required fields')
    expect(labelsMarkedRequired(screen.container)).toEqual(required)
    await expectNoAccessibilityViolations(screen.container)
  })

  it('shows each mistake by its field, once the user leaves it', async () => {
    const fetch = stubSaving()
    const { screen } = await renderRoute('/business-items/~/new')

    await type(screen, 'Canonical ID', '-widget')
    await type(screen, 'Measure', '12,5')
    await type(screen, 'Rank', '2.5')
    await userEvent.keyboard('{Tab}')

    await expectError(
      screen,
      'Canonical ID',
      'Use 1 to 64 letters, digits, dots, underscores, and hyphens, starting with a letter or digit.',
    )
    await expectError(
      screen,
      'Measure',
      'Enter a number, such as 12.5, with at most 14 digits before the point, and 4 after it.',
    )
    await expectError(
      screen,
      'Rank',
      'Enter a whole number from 1 to 2,147,483,647.',
    )
    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .not.toHaveAttribute('aria-invalid')
    await expectNoAccessibilityViolations(screen.container)
    expect(requestsTo(fetch, 'POST /api/business-items')).toEqual([])
  })

  // The new item's page and the trash are under `~`, so they hide no item.
  it.each(['new', 'trash'])(
    'saves an item whose canonical ID is %s, and shows it at that ID',
    async (canonicalId) => {
      const saved = { ...ITEM, canonicalId }
      stubApi({
        'POST /api/business-items': () => Response.json(saved, { status: 201 }),
        'GET /api/business-items': () => businessItems(saved),
      })
      const { screen, router } = await renderRoute('/business-items/~/new')

      await fillInEverything(screen)
      await type(screen, 'Canonical ID', canonicalId)
      await screen.getByRole('button', { name: 'Save' }).click()

      await expect
        .element(screen.getByRole('heading', { name: 'Widget' }))
        .toBeVisible()
      expect(router.state.location.pathname).toBe(
        `/business-items/${canonicalId}`,
      )
    },
  )

  it('shows an end before the start as a mistake of the end', async () => {
    stubSaving()
    const { screen } = await renderRoute('/business-items/~/new')

    await enterDateTime(screen, 'Start', '111720260930A')
    await enterDateTime(screen, 'End', '111720260900A')
    await screen.getByRole('textbox', { name: 'Name' }).click()

    await expect
      .element(screen.getByRole('spinbutton', { name: /^month, End/ }))
      .toHaveAccessibleDescription(/Enter an end that isn’t before the start\./)

    // Until the start is corrected, since that's as likely to be the mistake.
    await enterDateTime(screen, 'Start', '111720260830A')
    await screen.getByRole('textbox', { name: 'Name' }).click()
    await expect
      .element(screen.getByRole('spinbutton', { name: /^month, End/ }))
      .not.toHaveAccessibleDescription(/Enter an end/)
  })

  it('sends nothing while a field has a mistake, showing each, and moving to the first', async () => {
    const fetch = stubSaving()
    const { screen } = await renderRoute('/business-items/~/new')

    await type(screen, 'Name', 'Widget')
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(screen.getByRole('textbox', { name: 'Canonical ID' }))
      .toHaveFocus()
    await expectError(screen, 'Canonical ID', 'Enter a canonical ID.')
    await expectError(screen, 'Measure', 'Enter a measure.')
    await expectError(screen, 'Rank', 'Enter a rank.')
    for (const [label, message] of [
      ['Start', /Enter when it starts\./],
      ['End', /Enter when it ends\./],
    ] as const) {
      await expect
        .element(
          screen.getByRole('spinbutton', {
            name: new RegExp(`^month, ${label}`),
          }),
        )
        .toHaveAccessibleDescription(message)
    }
    await expect
      .element(screen.getByRole('radiogroup', { name: 'Tier' }))
      .toHaveAccessibleDescription(/Choose a tier\./)
    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .not.toHaveAttribute('aria-invalid')
    expect(requestsTo(fetch, 'POST /api/business-items')).toEqual([])
  })

  it('saves what the user entered, then shows the item', async () => {
    const fetch = stubSaving()
    const { screen, router } = await renderRoute('/business-items/~/new')

    await fillInEverything(screen)
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'Widget' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/business-items/widget-1')
    const [saved] = requestsTo(fetch, 'POST /api/business-items')
    expect(saved?.headers.get('X-XSRF-TOKEN')).toBe(ANTIFORGERY_TOKEN)
    const body = (await saved?.json()) as Record<string, unknown>
    expect(body).toMatchObject({
      canonicalId: 'widget-1',
      name: 'Widget',
      measure: '12.5',
      rank: 3,
      tier: 'B',
      notes: 'Fragile.',
    })
    // In the browser's time zone, as an instant.
    expect(new Date(body['start'] as string)).toEqual(
      new Date(2026, 10, 17, 9, 30),
    )
    expect(new Date(body['end'] as string)).toEqual(
      new Date(2026, 10, 17, 11, 30),
    )
  })

  it('shows what the API refused by its field, such as a canonical ID or rank that’s taken', async () => {
    stubSaving(() =>
      problem(400, 'badRequest', {
        errors: {
          canonicalId: [
            'Another finished business item in your team has this canonical ID.',
          ],
          rank: ['Another finished business item in your team has this rank.'],
        },
        errorCodes: { canonicalId: ['taken'], rank: ['taken'] },
      }),
    )
    const { screen } = await renderRoute('/business-items/~/new')

    await fillInEverything(screen)
    await screen.getByRole('button', { name: 'Save' }).click()

    await expectError(
      screen,
      'Canonical ID',
      'Another finished business item in your team has this canonical ID.',
    )
    await expectError(
      screen,
      'Rank',
      'Another finished business item in your team has this rank.',
    )
    await expect
      .element(screen.getByRole('textbox', { name: 'Canonical ID' }))
      .toHaveFocus()
    await expectNoAccessibilityViolations(screen.container)

    // Until the user changes it.
    await type(screen, 'Canonical ID', 'widget-2')
    await userEvent.keyboard('{Tab}')
    await expect
      .element(screen.getByRole('textbox', { name: 'Canonical ID' }))
      .not.toHaveAttribute('aria-invalid')
  })

  it('saves a draft with nothing, then shows it, untitled, among the drafts', async () => {
    const draft = {
      ...ITEM,
      canonicalId: null,
      draft: true,
      name: null,
      start: null,
      end: null,
      measure: null,
      rank: null,
      tier: null,
      notes: null,
    }
    const fetch = stubApi({
      'POST /api/business-items': () => Response.json(draft, { status: 201 }),
      [`GET /api/business-items/${ITEM.id}`]: () => Response.json(draft),
    })
    const { screen, router } = await renderRoute('/business-items/~/new')

    await toggleDraft(screen)
    for (const name of ['Canonical ID', 'Name', 'Measure', 'Rank']) {
      await expect
        .element(screen.getByRole('textbox', { name }))
        .not.toBeRequired()
    }
    await expectNoAccessibilityViolations(screen.container)
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'Untitled draft' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe(
      `/business-items/~/drafts/${ITEM.id}`,
    )
    const [saved] = requestsTo(fetch, 'POST /api/business-items')
    expect(await saved?.json()).toEqual({
      canonicalId: null,
      name: null,
      start: null,
      end: null,
      measure: null,
      rank: null,
      tier: null,
      notes: null,
      draft: true,
    })
  })

  it('still shows a draft’s mistakes by their fields', async () => {
    const fetch = stubSaving()
    const { screen } = await renderRoute('/business-items/~/new')

    await toggleDraft(screen)
    await type(screen, 'Rank', '2.5')
    await screen.getByRole('button', { name: 'Save' }).click()

    await expectError(
      screen,
      'Rank',
      'Enter a whole number from 1 to 2,147,483,647.',
    )
    for (const name of ['Canonical ID', 'Name']) {
      await expect
        .element(screen.getByRole('textbox', { name }))
        .not.toHaveAttribute('aria-invalid')
    }
    expect(requestsTo(fetch, 'POST /api/business-items')).toEqual([])
  })

  it('shows each empty required field at once, once the draft flag is cleared', async () => {
    stubSaving()
    const { screen } = await renderRoute('/business-items/~/new')
    await toggleDraft(screen)
    await type(screen, 'Canonical ID', 'widget-1')
    await type(screen, 'Name', 'Widget')

    await toggleDraft(screen)

    await expectError(screen, 'Measure', 'Enter a measure.')
    await expectError(screen, 'Rank', 'Enter a rank.')
    await expect
      .element(screen.getByRole('radiogroup', { name: 'Tier' }))
      .toHaveAccessibleDescription(/Choose a tier\./)
    await expect
      .element(screen.getByRole('spinbutton', { name: /^month, Start/ }))
      .toHaveAccessibleDescription(/Enter when it starts\./)
    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .not.toHaveAttribute('aria-invalid')
    await expectNoAccessibilityViolations(screen.container)
  })

  it('alerts the user when they seem to be offline', async () => {
    stubSaving(() => Promise.reject(new TypeError('Failed to fetch')))
    const { screen } = await renderRoute('/business-items/~/new')

    await fillInEverything(screen)
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'You seem to be offline. Check your connection, and try again.',
      )
  })
})

// The browser's back button, and its own prompt, on a reload or on leaving the SPA, are
// covered end to end, since the memory history that these tests use blocks neither.
describe('leaving the new item’s unsaved edits', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('asks first, keeping the edits until the user chooses to leave', async () => {
    stubSaving()
    const { screen, router } = await renderRoute('/business-items/~/new')
    await type(screen, 'Name', 'Widget')

    await backLink(screen).click()

    const dialog = leaveDialog()
    await expect.element(dialog).toBeVisible()
    await expect
      .element(dialog.getByRole('button', { name: 'Keep editing' }))
      .toHaveFocus()
    await expectNoAccessibilityViolations(dialog.element())

    await dialog.getByRole('button', { name: 'Keep editing' }).click()
    await expect.element(dialog).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/business-items/~/new')
    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .toHaveValue('Widget')

    await backLink(screen).click()
    await userEvent.keyboard('{Escape}')
    await expect.element(leaveDialog()).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/business-items/~/new')

    await backLink(screen).click()
    await leaveDialog().getByRole('button', { name: 'Leave' }).click()
    await expect
      .element(
        screen.getByRole('heading', { level: 1, name: 'Business items' }),
      )
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/business-items')
  })

  it('doesn’t ask without edits, nor once the user takes back what they typed', async () => {
    stubSaving()
    const { screen, router } = await renderRoute('/business-items/~/new')
    await type(screen, 'Name', 'Widget')
    await type(screen, 'Name', '  ')

    await backLink(screen).click()

    await expect
      .element(
        screen.getByRole('heading', { level: 1, name: 'Business items' }),
      )
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/business-items')
    expect(leaveDialog().all()).toHaveLength(0)
  })

  it('doesn’t ask on saving, nor on cancelling', async () => {
    stubSaving()
    const { screen, router } = await renderRoute('/business-items/~/new')
    await type(screen, 'Name', 'Widget')

    await screen.getByRole('link', { name: 'Cancel' }).click()
    await expect
      .element(
        screen.getByRole('heading', { level: 1, name: 'Business items' }),
      )
      .toBeVisible()

    await screen.getByRole('link', { name: 'Add a business item' }).click()
    await fillInEverything(screen)
    await screen.getByRole('button', { name: 'Save' }).click()
    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'Widget' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/business-items/widget-1')
    expect(leaveDialog().all()).toHaveLength(0)
  })
})

// The page's own, rather than the navigation's, which has a "Business items" too.
function backLink(screen: Screen) {
  return screen
    .getByRole('main')
    .getByRole('link', { name: 'Business items', exact: true })
}

// Outside `screen`, since React Aria portals it to the document's body.
function leaveDialog() {
  return page.getByRole('alertdialog', { name: 'Leave without saving?' })
}

async function type(screen: Screen, name: string, text: string) {
  const field = screen.getByRole('textbox', { name })
  await field.fill(text)
}

// By its label, which is what a user presses, since React Aria hides the input itself.
async function toggleDraft(screen: Screen) {
  await screen.getByText('Save as a draft', { exact: true }).click()
}

async function expectError(screen: Screen, name: string, message: string) {
  const field = screen.getByRole('textbox', { name })
  await expect.element(field).toHaveAttribute('aria-invalid', 'true')
  await expect
    .element(field)
    .toHaveAccessibleDescription(new RegExp(escape(message)))
}

// Typed into each segment in turn, from the month, in the `en` locale's order, such as
// `111720260930A` for 11/17/2026, 9:30 AM.
async function enterDateTime(screen: Screen, label: string, keys: string) {
  await screen
    .getByRole('spinbutton', { name: new RegExp(`^month, ${label}`) })
    .click()
  await userEvent.keyboard(keys)
}

async function fillInEverything(screen: Screen) {
  await type(screen, 'Canonical ID', 'widget-1')
  await type(screen, 'Name', 'Widget')
  await enterDateTime(screen, 'Start', '111720260930A')
  await enterDateTime(screen, 'End', '111720261130A')
  await type(screen, 'Measure', '12.5')
  await type(screen, 'Rank', '3')
  await screen.getByText('B', { exact: true }).click()
  await type(screen, 'Notes (optional)', 'Fragile.')
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
