import { expectNoAccessibilityViolations } from '@workspace/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import type { BusinessItem } from '../src/business-items/business-item.ts'
import type { Subitem } from '../src/subitems/subitem.ts'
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
  SUBITEM,
  subitems,
} from './support/stub-api.ts'

type Screen = Awaited<ReturnType<typeof renderRoute>>['screen']

const PAGE = '/business-items/widget-1/subitems/march-delivery'
const SUBITEM_PATH = `/api/business-items/${ITEM.id}/subitems/${SUBITEM.id}`
const PUT = `PUT ${SUBITEM_PATH}`
const GET = `GET ${SUBITEM_PATH}`

const EDITED: Subitem = {
  ...SUBITEM,
  name: 'Late delivery',
  month: '2027-04',
  version: 2,
}

// The subitem as another device saved it, after editing started, today.
const NEWER: Subitem = {
  ...SUBITEM,
  name: 'Changed elsewhere',
  version: 9,
  updatedAt: new Date().toISOString(),
  updatedDevice: 'Windows · Firefox',
}

/**
 * Stands in for the API, which finds `ITEM` at its canonical ID, and `SUBITEM` among its
 * subitems, then what it answers a save with, and each of `routes` as it says.
 */
function stubEditing(
  answer: () => Response | Promise<Response> = () => Response.json(EDITED),
  routes: Routes = {},
  item: BusinessItem = ITEM,
) {
  let found: Subitem = SUBITEM
  return stubApi({
    'GET /api/business-items': () => businessItems(item),
    [`GET /api/business-items/${ITEM.id}`]: () => Response.json(item),
    [`GET /api/business-items/${ITEM.id}/subitems`]: () => subitems(found),
    ...routes,
    [PUT]: async () => {
      const response = await answer()
      if (response.ok) {
        found = (await response.clone().json()) as Subitem
      }
      return response
    },
  })
}

/**
 * Stands in for the API, where the subitem changes after editing starts: the first save
 * is refused as stale, `findNewer` answers for the newer version, and each later save is
 * answered by `afterConflict`.
 */
function stubConflict({
  newer = NEWER,
  findNewer = () => Response.json(newer),
  afterConflict = () => Response.json(EDITED),
}: {
  newer?: Subitem
  findNewer?: () => Response
  afterConflict?: () => Response
} = {}) {
  let saves = 0
  return stubEditing(
    () => {
      saves += 1
      return saves === 1 ? problem(412, 'preconditionFailed') : afterConflict()
    },
    { [GET]: findNewer },
  )
}

// As the page shows a time, in the browser's time zone and the `en` locale.
function formatted(time: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('en', options).format(new Date(time))
}

async function startEditing(screen: Screen) {
  await screen.getByRole('button', { name: 'Edit' }).click()
  await expect
    .element(screen.getByRole('heading', { name: 'Edit march-delivery' }))
    .toBeVisible()
}

async function chooseMonth(screen: Screen, month: string) {
  await screen.getByRole('button', { name: /Month/ }).click()
  await page.getByRole('option', { name: month }).click()
}

// What the user enters, then saves.
async function saveEdits(screen: Screen) {
  await screen.getByRole('textbox', { name: 'Name' }).fill('Late delivery')
  await chooseMonth(screen, 'April')
  await screen.getByRole('button', { name: 'Save' }).click()
}

// The version that each save named.
function ifMatches(fetch: ReturnType<typeof stubApi>) {
  return requestsTo(fetch, PUT).map((request) =>
    request.headers.get('If-Match'),
  )
}

// Outside `screen`, since React Aria portals it to the document's body.
function leaveDialog() {
  return page.getByRole('alertdialog', { name: 'Leave without saving?' })
}

describe('editing a subitem', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('offers its name and month, as they are, but not its canonical ID', async () => {
    stubEditing()
    const { screen, router } = await renderRoute(PAGE)

    await startEditing(screen)

    expect(router.state.location.pathname).toBe(PAGE)
    await expect
      .element(screen.getByRole('heading', { name: 'Edit march-delivery' }))
      .toHaveFocus()
    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .toHaveValue('March delivery')
    await expect
      .element(screen.getByRole('button', { name: /Month/ }))
      .toHaveAccessibleName(/^March\b/)
    await expect
      .element(screen.getByRole('textbox', { name: 'Year' }))
      .toHaveValue('2027')
    expect(
      screen.getByRole('textbox', { name: 'Canonical ID' }).all(),
    ).toHaveLength(0)
    await expect
      .element(screen.getByRole('link', { name: 'Widget' }))
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
  })

  it('isn’t offered under a business item in the trash', async () => {
    const trashed: BusinessItem = {
      ...ITEM,
      deletedAt: '2026-12-15T09:00:00+00:00',
    }
    stubEditing(undefined, {}, trashed)
    const { screen } = await renderRoute(
      `/business-items/~/trash/${ITEM.id}/subitems/march-delivery`,
    )

    await expect
      .element(screen.getByRole('heading', { name: 'March delivery' }))
      .toBeVisible()
    expect(screen.getByRole('button', { name: 'Edit' }).all()).toHaveLength(0)
  })

  it('saves the changes, naming the version it edited, then shows the subitem', async () => {
    const fetch = stubEditing()
    const { screen, router } = await renderRoute(PAGE)
    await startEditing(screen)

    await saveEdits(screen)

    await expect
      .element(screen.getByRole('heading', { name: 'Late delivery' }))
      .toHaveFocus()
    await expect
      .element(
        screen
          .getByRole('status')
          .filter({ hasText: 'Your changes are saved.' }),
      )
      .toBeVisible()
    await expect.element(screen.getByText('April 2027')).toBeVisible()
    expect(router.state.location.pathname).toBe(PAGE)
    await expectNoAccessibilityViolations(screen.container)
    const [saved] = requestsTo(fetch, PUT)
    expect(saved?.headers.get('If-Match')).toBe('"1"')
    expect(saved?.headers.get('X-XSRF-TOKEN')).toBe(ANTIFORGERY_TOKEN)
    expect(await saved?.json()).toEqual({
      name: 'Late delivery',
      month: '2027-04',
      draft: false,
    })
  })

  it('names the newer version when edited again', async () => {
    const fetch = stubEditing()
    const { screen } = await renderRoute(PAGE)
    await startEditing(screen)
    await screen.getByRole('button', { name: 'Save' }).click()
    await expect
      .element(screen.getByRole('heading', { name: 'Late delivery' }))
      .toBeVisible()

    await screen.getByRole('button', { name: 'Edit' }).click()
    await screen.getByRole('button', { name: 'Save' }).click()

    await vi.waitFor(() => {
      expect(ifMatches(fetch)).toEqual(['"1"', '"2"'])
    })
  })

  // Otherwise a newer version that arrives meanwhile would be overwritten unknowingly.
  it('names the version that it started from, whatever is fetched meanwhile', async () => {
    let found: Subitem = SUBITEM
    const fetch = stubEditing(undefined, {
      [`GET /api/business-items/${ITEM.id}/subitems`]: () => subitems(found),
    })
    const { screen, queryClient } = await renderRoute(PAGE)
    await startEditing(screen)

    found = NEWER
    await queryClient.refetchQueries({ queryKey: ['subitems'] })
    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .toHaveValue('March delivery')
    await screen.getByRole('button', { name: 'Save' }).click()

    await vi.waitFor(() => {
      expect(ifMatches(fetch)).toEqual(['"1"'])
    })
  })

  it('shows each mistake by its field, and sends nothing', async () => {
    const fetch = stubEditing()
    const { screen } = await renderRoute(PAGE)
    await startEditing(screen)

    await screen.getByRole('textbox', { name: 'Name' }).fill('')
    await screen.getByRole('textbox', { name: 'Year' }).fill('0')
    await screen.getByRole('button', { name: 'Save' }).click()

    const name = screen.getByRole('textbox', { name: 'Name' })
    await expect.element(name).toHaveAccessibleDescription(/Enter a name\./)
    await expect.element(name).toHaveFocus()
    await expect
      .element(screen.getByRole('textbox', { name: 'Year' }))
      .toHaveAccessibleDescription(/Enter a year from 1 to 9999\./)
    expect(requestsTo(fetch, PUT)).toEqual([])
  })

  it('shows what the API refused by its field, such as a month that another subitem has', async () => {
    stubEditing(() =>
      problem(400, 'badRequest', {
        errors: { month: ['Taken.'] },
        errorCodes: { month: ['taken'] },
      }),
    )
    const { screen } = await renderRoute(PAGE)
    await startEditing(screen)

    await saveEdits(screen)

    await expect
      .element(
        screen.getByText(
          'Another subitem of this business item has this month.',
          { exact: true },
        ),
      )
      .toBeVisible()
  })

  it('shows the subitem as it is now when cancelled, saving nothing', async () => {
    let found: Subitem = SUBITEM
    const fetch = stubEditing(undefined, {
      [`GET /api/business-items/${ITEM.id}/subitems`]: () => subitems(found),
    })
    const { screen } = await renderRoute(PAGE)
    await startEditing(screen)
    await screen.getByRole('textbox', { name: 'Name' }).fill('Not kept')

    found = NEWER
    await screen.getByRole('button', { name: 'Cancel' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'Changed elsewhere' }))
      .toHaveFocus()
    expect(requestsTo(fetch, PUT)).toEqual([])
    expect(screen.getByText('Your changes are saved.').all()).toHaveLength(0)
  })
})

describe('a subitem’s edit conflict', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('says where and when the subitem changed, keeping what the user entered', async () => {
    stubConflict()
    const { screen } = await renderRoute(PAGE)
    await startEditing(screen)

    await saveEdits(screen)

    const alert = screen.getByRole('alert')
    await expect
      .element(alert)
      .toHaveTextContent(
        `This subitem was changed on Windows · Firefox at ${formatted(NEWER.updatedAt, { timeStyle: 'short' })}, after you started editing it. Your edits aren’t saved. Reload to edit the newer version, with your edits listed beside it, or overwrite it with your edits.`,
      )
    await expect.element(alert).toHaveFocus()
    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .toHaveValue('Late delivery')
    await expectNoAccessibilityViolations(screen.container)
  })

  it('says the date too when the subitem changed on an earlier day, and no device when it has none', async () => {
    const earlier = '2026-11-02T12:00:00+00:00'
    stubConflict({
      newer: { ...NEWER, updatedAt: earlier, updatedDevice: null },
    })
    const { screen } = await renderRoute(PAGE)
    await startEditing(screen)

    await saveEdits(screen)

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        `This subitem was changed at ${formatted(earlier, { dateStyle: 'medium', timeStyle: 'short' })}, after you started editing it. Your edits aren’t saved. Reload to edit the newer version, with your edits listed beside it, or overwrite it with your edits.`,
      )
  })

  it('reloads the newer version, listing what the user entered, then saves over it', async () => {
    const fetch = stubConflict()
    const { screen } = await renderRoute(PAGE)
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
    expect(
      unsaved
        .getByRole('term')
        .elements()
        .map((term) => term.textContent),
    ).toEqual(['Name', 'Month'])
    expect(
      unsaved
        .getByRole('definition')
        .elements()
        .map((definition) => definition.textContent),
    ).toEqual(['Late delivery', 'April 2027'])
    expect(screen.getByRole('alert').all()).toHaveLength(0)
    await expectNoAccessibilityViolations(screen.container)

    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'Late delivery' }))
      .toBeVisible()
    expect(ifMatches(fetch)).toEqual(['"1"', '"9"'])
  })

  it('overwrites the newer version with what the user entered', async () => {
    const fetch = stubConflict()
    const { screen } = await renderRoute(PAGE)
    await startEditing(screen)
    await saveEdits(screen)

    await screen.getByRole('button', { name: 'Overwrite' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'Late delivery' }))
      .toHaveFocus()
    expect(ifMatches(fetch)).toEqual(['"1"', '"9"'])
    const overwritten: unknown = await requestsTo(fetch, PUT)[1]?.json()
    expect(overwritten).toEqual({
      name: 'Late delivery',
      month: '2027-04',
      draft: false,
    })
  })

  it('names its own version, rather than the newer one, when saved after a conflict', async () => {
    const fetch = stubConflict({
      afterConflict: () => problem(412, 'preconditionFailed'),
    })
    const { screen } = await renderRoute(PAGE)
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
      expect(ifMatches(fetch)).toEqual(['"1"', '"1"'])
    })
  })

  it('says only that the subitem changed when the newer version can’t be loaded', async () => {
    stubConflict({ findNewer: badGateway })
    const { screen } = await renderRoute(PAGE)
    await startEditing(screen)

    await saveEdits(screen)

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'This subitem changed after you started editing it, and we couldn’t load the newer version, so your changes weren’t saved. Try saving again in a moment.',
      )
    expect(
      screen.getByRole('button', { name: 'Overwrite' }).all(),
    ).toHaveLength(0)
  })
})

describe('leaving a subitem’s unsaved edits', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('asks first, and doesn’t ask without edits', async () => {
    stubEditing()
    const { screen, router } = await renderRoute(PAGE)
    await startEditing(screen)
    await screen.getByRole('textbox', { name: 'Year' }).fill('2028')

    await screen.getByRole('link', { name: 'Widget' }).click()
    await expect.element(leaveDialog()).toBeVisible()
    await leaveDialog().getByRole('button', { name: 'Keep editing' }).click()
    expect(router.state.location.pathname).toBe(PAGE)

    // As it was, but for the spaces around it, which saving trims.
    await screen.getByRole('textbox', { name: 'Year' }).fill('2027')
    await screen.getByRole('textbox', { name: 'Name' }).fill(' March delivery ')
    await screen.getByRole('link', { name: 'Widget' }).click()
    await expect
      .poll(() => router.state.location.pathname)
      .toBe('/business-items/widget-1')
    expect(leaveDialog().all()).toHaveLength(0)
  })
})
