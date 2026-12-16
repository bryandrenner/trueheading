import { expectNoAccessibilityViolations } from '@workspace/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import type { BusinessItem } from '../src/business-items/business-item.ts'
import { renderRoute } from './support/render-route.tsx'
import {
  ANTIFORGERY_TOKEN,
  badGateway,
  businessItems,
  ITEM,
  problem,
  requestsTo,
  type Routes,
  stubApi,
} from './support/stub-api.ts'

type Screen = Awaited<ReturnType<typeof renderRoute>>['screen']

const PUT = `PUT /api/business-items/${ITEM.id}`

// An empty draft, which hasn't even a canonical ID.
const DRAFT: BusinessItem = {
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

const EDITED: BusinessItem = { ...ITEM, name: 'Edited widget', version: 4 }

// Stands in for the API, which finds `item`, then what it answers a save with, and each
// of `routes` as it says.
function stubEditing(
  answer: () => Response | Promise<Response> = () => Response.json(EDITED),
  item: BusinessItem = ITEM,
  routes: Routes = {},
) {
  let found = item
  return stubApi({
    ...routes,
    'GET /api/business-items': () => businessItems(found),
    [PUT]: async () => {
      const response = await answer()
      if (response.ok) {
        found = (await response.clone().json()) as BusinessItem
      }
      return response
    },
  })
}

// The item as another device saved it, after editing started, today.
const NEWER: BusinessItem = {
  ...ITEM,
  name: 'Changed elsewhere',
  version: 9,
  updatedAt: new Date().toISOString(),
  updatedDevice: 'iPhone · Safari',
}

const GET = `GET /api/business-items/${ITEM.id}`

const DRAFT_PAGE = `/business-items/~/drafts/${ITEM.id}`

// Toasts show over every page, outside the app's own element.
const toasts = () => page.getByRole('alertdialog')

/**
 * Stands in for the API, where the item changes after editing starts: the first save is
 * refused as stale, `findNewer` answers for the newer version, and each later save is
 * answered by `afterConflict`.
 */
function stubConflict({
  newer = NEWER,
  findNewer = () => Response.json(newer),
  afterConflict = () => Response.json(EDITED),
}: {
  newer?: BusinessItem
  findNewer?: () => Response
  afterConflict?: () => Response
} = {}) {
  let saves = 0
  return stubEditing(
    () => {
      saves += 1
      return saves === 1 ? problem(412, 'preconditionFailed') : afterConflict()
    },
    ITEM,
    { [GET]: findNewer },
  )
}

// As the page shows a time, in the browser's time zone and the `en` locale.
function formatted(time: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('en', options).format(new Date(time))
}

// What the user enters, then saves.
async function saveEdits(screen: Screen) {
  await screen.getByRole('textbox', { name: 'Name' }).fill('Edited widget')
  await screen.getByRole('button', { name: 'Save' }).click()
}

// The version that each save named.
function ifMatches(fetch: ReturnType<typeof stubApi>) {
  return requestsTo(fetch, PUT).map((request) =>
    request.headers.get('If-Match'),
  )
}

async function startEditing(screen: Screen) {
  await screen.getByRole('button', { name: 'Edit' }).click()
  await expect
    .element(screen.getByRole('heading', { name: /^Edit / }))
    .toBeVisible()
}

// Outside `screen`, since React Aria portals it to the document's body.
function leaveDialog() {
  return page.getByRole('alertdialog', { name: 'Leave without saving?' })
}

// The page's own, rather than the navigation's, which has a "Business items" too.
function backLink(screen: Screen) {
  return screen
    .getByRole('main')
    .getByRole('link', { name: 'Business items', exact: true })
}

describe('leaving an item’s unsaved edits', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('asks first, keeping the edits until the user chooses to leave', async () => {
    stubEditing()
    const { screen, router } = await renderRoute('/business-items/widget-1')
    await startEditing(screen)
    await screen.getByRole('textbox', { name: 'Name' }).fill('Edited widget')

    await backLink(screen).click()
    const dialog = leaveDialog()
    await expect.element(dialog).toBeVisible()
    await expect
      .element(dialog.getByRole('button', { name: 'Keep editing' }))
      .toHaveFocus()
    await expectNoAccessibilityViolations(dialog.element())
    await userEvent.keyboard('{Escape}')
    await expect.element(dialog).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/business-items/widget-1')
    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .toHaveValue('Edited widget')

    await backLink(screen).click()
    await leaveDialog().getByRole('button', { name: 'Leave' }).click()
    await expect
      .element(
        screen.getByRole('heading', { level: 1, name: 'Business items' }),
      )
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/business-items')
  })

  it('counts a changed time, or draft flag, as an edit', async () => {
    stubEditing()
    const { screen } = await renderRoute('/business-items/widget-1')
    await startEditing(screen)

    await screen.getByText('Save as a draft', { exact: true }).click()
    await backLink(screen).click()
    await expect.element(leaveDialog()).toBeVisible()
    await leaveDialog().getByRole('button', { name: 'Keep editing' }).click()
    await screen.getByText('Save as a draft', { exact: true }).click()

    await screen.getByRole('spinbutton', { name: /^day, Start/ }).click()
    await userEvent.keyboard('{ArrowUp}')
    await backLink(screen).click()
    await expect.element(leaveDialog()).toBeVisible()
  })

  it('doesn’t ask without edits, nor after saving or cancelling them', async () => {
    stubEditing()
    const { screen, router } = await renderRoute('/business-items/widget-1')

    await startEditing(screen)
    await saveEdits(screen)
    await expect
      .element(screen.getByText('Your changes are saved.'))
      .toBeVisible()

    await startEditing(screen)
    await screen.getByRole('textbox', { name: 'Name' }).fill('Not kept')
    await screen.getByRole('button', { name: 'Cancel' }).click()

    await startEditing(screen)
    await backLink(screen).click()
    await expect
      .element(
        screen.getByRole('heading', { level: 1, name: 'Business items' }),
      )
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/business-items')
    expect(leaveDialog().all()).toHaveLength(0)
  })

  it('doesn’t ask after reloading a newer version, until the user edits it', async () => {
    stubConflict()
    const { screen } = await renderRoute('/business-items/widget-1')
    await startEditing(screen)
    await saveEdits(screen)

    await screen.getByRole('button', { name: 'Reload' }).click()
    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .toHaveValue('Changed elsewhere')
    await backLink(screen).click()

    await expect
      .element(
        screen.getByRole('heading', { level: 1, name: 'Business items' }),
      )
      .toBeVisible()
    expect(leaveDialog().all()).toHaveLength(0)
  })
})

describe('editing a BusinessItem', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('offers every field but the canonical ID, as it is', async () => {
    stubEditing()
    const { screen, router } = await renderRoute('/business-items/widget-1')

    await startEditing(screen)

    expect(router.state.location.pathname).toBe('/business-items/widget-1')
    await expect
      .element(screen.getByRole('heading', { name: 'Edit widget-1' }))
      .toHaveFocus()
    for (const [name, value] of [
      ['Name', 'Widget'],
      ['Measure', '12.5'],
      ['Rank', '3'],
      ['Notes (optional)', 'Fragile.\nKeep dry.'],
    ] as const) {
      await expect
        .element(screen.getByRole('textbox', { name }))
        .toHaveValue(value)
    }
    await expect
      .element(screen.getByRole('radio', { name: 'B', exact: true }))
      .toBeChecked()
    await expect
      .element(screen.getByRole('spinbutton', { name: /^day, Start/ }))
      .toHaveTextContent('17')
    await expect
      .element(screen.getByRole('checkbox', { name: 'Save as a draft' }))
      .not.toBeChecked()
    expect(
      screen.getByRole('textbox', { name: 'Canonical ID' }).all(),
    ).toHaveLength(0)
    await expectNoAccessibilityViolations(screen.container)
  })

  it('saves the changes, naming the version it edited, then shows the item', async () => {
    const fetch = stubEditing()
    const { screen } = await renderRoute('/business-items/widget-1')
    await startEditing(screen)

    await screen.getByRole('textbox', { name: 'Name' }).fill('Edited widget')
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'Edited widget' }))
      .toHaveFocus()
    await expect
      .element(
        screen
          .getByRole('status')
          .filter({ hasText: 'Your changes are saved.' }),
      )
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
    const [saved] = requestsTo(fetch, PUT)
    expect(saved?.headers.get('If-Match')).toBe('"3"')
    expect(saved?.headers.get('X-XSRF-TOKEN')).toBe(ANTIFORGERY_TOKEN)
    expect(await saved?.json()).toEqual({
      name: 'Edited widget',
      start: ITEM.start,
      end: ITEM.end,
      measure: '12.5',
      rank: 3,
      tier: 'B',
      notes: 'Fragile.\nKeep dry.',
      draft: false,
    })
  })

  it('names the newer version when edited again', async () => {
    const fetch = stubEditing()
    const { screen } = await renderRoute('/business-items/widget-1')
    await startEditing(screen)
    await screen.getByRole('button', { name: 'Save' }).click()
    await expect
      .element(screen.getByRole('heading', { name: 'Edited widget' }))
      .toBeVisible()

    await startEditing(screen)
    await screen.getByRole('button', { name: 'Save' }).click()

    await vi.waitFor(() => {
      expect(
        requestsTo(fetch, PUT).map((request) =>
          request.headers.get('If-Match'),
        ),
      ).toEqual(['"3"', '"4"'])
    })
  })

  // Otherwise a newer version that arrives meanwhile would be overwritten unknowingly.
  it('names the version that it started from, whatever is fetched meanwhile', async () => {
    let found: BusinessItem = ITEM
    const fetch = stubApi({
      'GET /api/business-items': () => businessItems(found),
      [PUT]: () => Response.json(EDITED),
    })
    const { screen, queryClient } = await renderRoute(
      '/business-items/widget-1',
    )
    await startEditing(screen)

    found = { ...ITEM, name: 'Changed elsewhere', version: 9 }
    await queryClient.refetchQueries({ queryKey: ['businessItems'] })
    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .toHaveValue('Widget')
    await screen.getByRole('button', { name: 'Save' }).click()

    await vi.waitFor(() => {
      expect(requestsTo(fetch, PUT)[0]?.headers.get('If-Match')).toBe('"3"')
    })
  })

  it('keeps what the user entered when a background fetch fails', async () => {
    let respond = () => businessItems(ITEM)
    stubApi({ 'GET /api/business-items': () => respond() })
    const { screen, queryClient } = await renderRoute(
      '/business-items/widget-1',
    )
    await startEditing(screen)
    await screen.getByRole('textbox', { name: 'Name' }).fill('Edited widget')

    respond = badGateway
    await queryClient.refetchQueries({ queryKey: ['businessItems'] })

    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .toHaveValue('Edited widget')
  })

  it('says where and when the item changed, keeping what the user entered', async () => {
    stubConflict()
    const { screen } = await renderRoute('/business-items/widget-1')
    await startEditing(screen)

    await saveEdits(screen)

    const alert = screen.getByRole('alert')
    await expect
      .element(alert)
      .toHaveTextContent(
        `This business item was changed on iPhone · Safari at ${formatted(NEWER.updatedAt, { timeStyle: 'short' })}, after you started editing it. Your edits aren’t saved. Reload to edit the newer version, with your edits listed beside it, or overwrite it with your edits.`,
      )
    await expect.element(alert).toHaveFocus()
    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .toHaveValue('Edited widget')
    await expectNoAccessibilityViolations(screen.container)
  })

  it('says the date too when the item changed on an earlier day, and no device when it has none', async () => {
    stubConflict({
      newer: { ...NEWER, updatedAt: ITEM.updatedAt, updatedDevice: null },
    })
    const { screen } = await renderRoute('/business-items/widget-1')
    await startEditing(screen)

    await saveEdits(screen)

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        `This business item was changed at ${formatted(ITEM.updatedAt, { dateStyle: 'medium', timeStyle: 'short' })}, after you started editing it. Your edits aren’t saved. Reload to edit the newer version, with your edits listed beside it, or overwrite it with your edits.`,
      )
  })

  it('reloads the newer version, listing what the user entered, then saves over it', async () => {
    const fetch = stubConflict()
    const { screen } = await renderRoute('/business-items/widget-1')
    await startEditing(screen)
    await saveEdits(screen)

    await screen.getByRole('button', { name: 'Reload' }).click()

    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .toHaveValue('Changed elsewhere')
    const unsaved = screen.getByRole('region', { name: 'Your unsaved edits' })
    await expect
      .element(unsaved.getByRole('heading', { name: 'Your unsaved edits' }))
      .toHaveFocus()
    await expect.element(unsaved.getByRole('term')).toHaveTextContent('Name')
    await expect
      .element(unsaved.getByRole('definition'))
      .toHaveTextContent('Edited widget')
    expect(screen.getByRole('alert').all()).toHaveLength(0)
    await expectNoAccessibilityViolations(screen.container)

    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'Edited widget' }))
      .toBeVisible()
    expect(ifMatches(fetch)).toEqual(['"3"', '"9"'])
  })

  it('overwrites the newer version with what the user entered', async () => {
    const fetch = stubConflict()
    const { screen } = await renderRoute('/business-items/widget-1')
    await startEditing(screen)
    await saveEdits(screen)

    await screen.getByRole('button', { name: 'Overwrite' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'Edited widget' }))
      .toHaveFocus()
    await expect
      .element(
        screen
          .getByRole('status')
          .filter({ hasText: 'Your changes are saved.' }),
      )
      .toBeVisible()
    expect(ifMatches(fetch)).toEqual(['"3"', '"9"'])
    const overwritten: unknown = await requestsTo(fetch, PUT)[1]?.json()
    expect(overwritten).toMatchObject({ name: 'Edited widget', rank: 3 })
  })

  it('shows what overwriting is refused with by its field', async () => {
    stubConflict({
      afterConflict: () =>
        problem(400, 'badRequest', {
          errors: {
            rank: [
              'Another finished business item in your team has this rank.',
            ],
          },
          errorCodes: { rank: ['taken'] },
        }),
    })
    const { screen } = await renderRoute('/business-items/widget-1')
    await startEditing(screen)
    await saveEdits(screen)

    await screen.getByRole('button', { name: 'Overwrite' }).click()

    await expect
      .element(screen.getByRole('textbox', { name: 'Rank' }))
      .toHaveAccessibleDescription(
        /Another finished business item in your team has this rank\./,
      )
    await expect
      .element(screen.getByRole('button', { name: 'Overwrite' }))
      .toBeVisible()

    // Reloading starts afresh, though the newer version has the same rank.
    await screen.getByRole('button', { name: 'Reload' }).click()
    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .toHaveValue('Changed elsewhere')
    await expect
      .element(screen.getByRole('textbox', { name: 'Rank' }))
      .not.toHaveAttribute('aria-invalid')
  })

  it('names its own version, rather than the newer one, when saved after a conflict', async () => {
    const fetch = stubConflict({
      afterConflict: () => problem(412, 'preconditionFailed'),
    })
    const { screen } = await renderRoute('/business-items/widget-1')
    await startEditing(screen)
    await saveEdits(screen)
    await expect
      .element(screen.getByRole('button', { name: 'Overwrite' }))
      .toBeVisible()

    // A mistake keeps it from overwriting, and what's saved next isn't an overwrite.
    const name = screen.getByRole('textbox', { name: 'Name' })
    await name.fill('')
    await screen.getByRole('button', { name: 'Overwrite' }).click()
    await expect.element(name).toHaveAccessibleDescription(/Enter a name\./)
    await name.fill('Edited again')
    await userEvent.keyboard('{Enter}')

    await vi.waitFor(() => {
      expect(ifMatches(fetch)).toEqual(['"3"', '"3"'])
    })
  })

  it('says only that the item changed when the newer version can’t be loaded', async () => {
    stubConflict({ findNewer: badGateway })
    const { screen } = await renderRoute('/business-items/widget-1')
    await startEditing(screen)

    await saveEdits(screen)

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'This business item changed after you started editing it, and we couldn’t load the newer version, so your changes weren’t saved. Try saving again in a moment.',
      )
    expect(
      screen.getByRole('button', { name: 'Overwrite' }).all(),
    ).toHaveLength(0)
    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .toHaveValue('Edited widget')
  })

  it('says when the item was moved to the trash meanwhile, keeping what the user entered', async () => {
    stubEditing(() => problem(409, 'inTrash'))
    const { screen } = await renderRoute('/business-items/widget-1')
    await startEditing(screen)

    await saveEdits(screen)

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'This business item is in the trash, so it can’t be changed. Restore it first.',
      )
    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .toHaveValue('Edited widget')
  })

  it('shows the item as it is now when cancelled, saving nothing', async () => {
    let found: BusinessItem = ITEM
    const fetch = stubApi({
      'GET /api/business-items': () => businessItems(found),
    })
    const { screen } = await renderRoute('/business-items/widget-1')
    await startEditing(screen)
    await screen.getByRole('textbox', { name: 'Name' }).fill('Edited widget')

    found = { ...ITEM, name: 'Changed elsewhere', version: 9 }
    await screen.getByRole('button', { name: 'Cancel' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'Changed elsewhere' }))
      .toBeVisible()
    expect(requestsTo(fetch, PUT)).toEqual([])
    expect(screen.getByText('Your changes are saved.').all()).toHaveLength(0)
  })

  it('shows each mistake by its field, and sends nothing', async () => {
    const fetch = stubEditing()
    const { screen } = await renderRoute('/business-items/widget-1')
    await startEditing(screen)

    await screen.getByRole('textbox', { name: 'Name' }).fill('')
    await screen.getByRole('textbox', { name: 'Rank' }).fill('2.5')
    await screen.getByRole('button', { name: 'Save' }).click()

    const name = screen.getByRole('textbox', { name: 'Name' })
    await expect.element(name).toHaveAccessibleDescription(/Enter a name\./)
    await expect.element(name).toHaveFocus()
    await expect
      .element(screen.getByRole('textbox', { name: 'Rank' }))
      .toHaveAccessibleDescription(/Enter a whole number/)
    expect(requestsTo(fetch, PUT)).toEqual([])
  })

  it('shows what the API refused by its field', async () => {
    stubEditing(() =>
      problem(400, 'badRequest', {
        errors: {
          rank: ['Another finished business item in your team has this rank.'],
        },
        errorCodes: { rank: ['taken'] },
      }),
    )
    const { screen } = await renderRoute('/business-items/widget-1')
    await startEditing(screen)

    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(screen.getByRole('textbox', { name: 'Rank' }))
      .toHaveAccessibleDescription(
        /Another finished business item in your team has this rank\./,
      )
  })

  it('requires a draft’s empty fields once its flag is cleared', async () => {
    const fetch = stubEditing(undefined, DRAFT, {
      [GET]: () => Response.json(DRAFT),
    })
    const { screen } = await renderRoute(DRAFT_PAGE)
    await startEditing(screen)
    await expect
      .element(screen.getByRole('checkbox', { name: 'Save as a draft' }))
      .toBeChecked()

    await expect
      .element(screen.getByRole('heading', { name: 'Edit Untitled draft' }))
      .toBeVisible()

    await screen.getByText('Save as a draft', { exact: true }).click()

    await expect
      .element(screen.getByRole('textbox', { name: 'Canonical ID' }))
      .toHaveAccessibleDescription(/Enter a canonical ID\./)
    await expect
      .element(screen.getByRole('textbox', { name: 'Measure' }))
      .toHaveAccessibleDescription(/Enter a measure\./)
    expect(requestsTo(fetch, PUT)).toEqual([])
  })

  it('saves a finished item as a draft, then goes to its page among the drafts', async () => {
    const drafted: BusinessItem = { ...ITEM, draft: true, version: 4 }
    stubEditing(() => Response.json(drafted), ITEM, {
      [GET]: () => Response.json(drafted),
    })
    const { screen, router } = await renderRoute('/business-items/widget-1')
    await startEditing(screen)

    await screen.getByText('Save as a draft', { exact: true }).click()
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(toasts().getByText('Your changes are saved.'))
      .toBeVisible()
    await expect.poll(() => router.state.location.pathname).toBe(DRAFT_PAGE)
    await expect
      .element(screen.getByText('Draft', { exact: true }))
      .toBeVisible()
    // The back link, above the subitems' own Drafts link.
    await expect
      .element(screen.getByRole('link', { name: 'Drafts' }).first())
      .toHaveAttribute('href', '/business-items/~/drafts')
  })

  it('changes a draft’s canonical ID as it finishes it, then goes to its page at that ID', async () => {
    const draft: BusinessItem = {
      ...ITEM,
      canonicalId: 'widget-0',
      draft: true,
    }
    const fetch = stubEditing(
      () => Response.json({ ...ITEM, version: 4 }),
      draft,
      { [GET]: () => Response.json(draft) },
    )
    const { screen, router } = await renderRoute(DRAFT_PAGE)
    await startEditing(screen)
    await expect
      .element(screen.getByRole('link', { name: 'Drafts' }))
      .toBeVisible()
    const canonicalId = screen.getByRole('textbox', { name: 'Canonical ID' })
    await expect.element(canonicalId).toHaveValue('widget-0')
    await expect.element(canonicalId).not.toBeRequired()

    await canonicalId.fill('widget-1')
    await screen.getByText('Save as a draft', { exact: true }).click()
    await expect.element(canonicalId).toBeRequired()
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(toasts().getByText('Your changes are saved.'))
      .toBeVisible()
    await expect
      .poll(() => router.state.location.pathname)
      .toBe('/business-items/widget-1')
    await expect
      .element(screen.getByRole('heading', { name: 'Widget' }))
      .toBeVisible()
    expect(screen.getByText('Draft', { exact: true }).all()).toHaveLength(0)
    const [saved] = requestsTo(fetch, PUT)
    expect(await saved?.json()).toMatchObject({
      canonicalId: 'widget-1',
      draft: false,
    })
  })
})
