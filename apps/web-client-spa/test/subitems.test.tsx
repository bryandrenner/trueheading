import { expectNoAccessibilityViolations } from '@workspace/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import type { BusinessItem } from '../src/business-items/business-item.ts'
import type { Subitem } from '../src/subitems/subitem.ts'
import { expectOnTheLineAfter } from './support/layout.ts'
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
  SUBITEM,
  subitemPage,
  subitems,
} from './support/stub-api.ts'

type Screen = Awaited<ReturnType<typeof renderRoute>>['screen']

const LIST_ITEMS = 'GET /api/business-items'
const GET_ITEM = `GET /api/business-items/${ITEM.id}`
const LIST_SUBITEMS = `GET /api/business-items/${ITEM.id}/subitems`
const CREATE_SUBITEM = `POST /api/business-items/${ITEM.id}/subitems`

const DRAFT: BusinessItem = { ...ITEM, draft: true }
const TRASHED: BusinessItem = {
  ...ITEM,
  deletedAt: '2026-12-15T09:00:00+00:00',
}

const APRIL: Subitem = {
  ...SUBITEM,
  id: '0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e51',
  canonicalId: 'april-delivery',
  name: 'April delivery',
  month: '2027-04',
}

// Stands in for the API, with `ITEM` at its canonical ID, and its subitem `SUBITEM`.
function stubItemWithSubitem(routes: Parameters<typeof stubApi>[0] = {}) {
  return stubApi({
    [LIST_ITEMS]: () => businessItems(ITEM),
    [GET_ITEM]: () => Response.json(ITEM),
    [LIST_SUBITEMS]: () => subitems(SUBITEM),
    ...routes,
  })
}

describe('adding a subitem', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    ['finished', ITEM, '/business-items/widget-1'],
    ['draft', DRAFT, `/business-items/~/drafts/${ITEM.id}`],
  ])(
    'is offered on a %s business item’s page, under its address',
    async (_, item, address) => {
      stubApi({
        [LIST_ITEMS]: () => businessItems(item),
        [GET_ITEM]: () => Response.json(item),
      })
      const { screen, router } = await renderRoute(address)

      await screen.getByRole('link', { name: 'Add a subitem' }).click()

      await expect
        .element(screen.getByRole('heading', { name: 'Add a subitem' }))
        .toBeVisible()
      expect(router.state.location.pathname).toBe(`${address}/subitems/~/new`)
    },
  )

  it('isn’t offered on a business item’s page in the trash', async () => {
    stubApi({ [GET_ITEM]: () => Response.json(TRASHED) })
    const { screen } = await renderRoute(`/business-items/~/trash/${ITEM.id}`)

    await expect
      .element(screen.getByRole('button', { name: 'Restore' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: 'Add a subitem' }))
      .not.toBeInTheDocument()
  })

  it('asks for each field, with the month of the year chosen from a list', async () => {
    stubItemWithSubitem()
    const { screen } = await renderRoute(
      '/business-items/widget-1/subitems/~/new',
    )

    for (const name of ['Canonical ID', 'Name', 'Year']) {
      await expect.element(screen.getByRole('textbox', { name })).toBeRequired()
    }
    await screen.getByRole('button', { name: /^Choose a month Month/ }).click()
    await expect
      .element(page.getByRole('option', { name: 'December' }))
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
  })

  it('marks each required field with an asterisk, which a note explains, as its draft flag requires', async () => {
    stubItemWithSubitem()
    const { screen } = await renderRoute(
      '/business-items/widget-1/subitems/~/new',
    )

    await expect
      .poll(() => requiredFieldsNote(screen.container))
      .toBe('* Required fields')
    expect(labelsMarkedRequired(screen.container)).toEqual([
      'Canonical ID',
      'Name',
      'Month',
      'Year',
    ])

    await screen.getByText('Save as a draft', { exact: true }).click()

    await expect
      .poll(() => requiredFieldsNote(screen.container))
      .toBeUndefined()
    expect(labelsMarkedRequired(screen.container)).toEqual([])

    // A draft's year needs its month, and its month its year.
    await screen.getByRole('textbox', { name: 'Year' }).fill('2027')

    await expect
      .poll(() => requiredFieldsNote(screen.container))
      .toBe('* Required fields')
    expect(labelsMarkedRequired(screen.container)).toEqual(['Month', 'Year'])
    await expectNoAccessibilityViolations(screen.container)
  })

  it('links back to its business item', async () => {
    stubItemWithSubitem()
    const { screen, router } = await renderRoute(
      '/business-items/widget-1/subitems/~/new',
    )

    await screen.getByRole('link', { name: 'Widget' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'Widget', level: 1 }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/business-items/widget-1')
  })

  it('shows each mistake by its field, once the user leaves it', async () => {
    const fetch = stubItemWithSubitem()
    const { screen } = await renderRoute(
      '/business-items/widget-1/subitems/~/new',
    )

    await screen.getByRole('textbox', { name: 'Canonical ID' }).fill('-march')
    await screen.getByRole('textbox', { name: 'Year' }).fill('0')
    await screen.getByRole('textbox', { name: 'Name' }).click()

    await expectError(
      screen,
      'Canonical ID',
      'Use 1 to 64 letters, digits, dots, underscores, and hyphens, starting with a letter or digit.',
    )
    await expectError(screen, 'Year', 'Enter a year from 1 to 9999.')
    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .not.toHaveAttribute('aria-invalid')
    expect(requestsTo(fetch, CREATE_SUBITEM)).toEqual([])
  })

  it('sends nothing while a field has a mistake, showing each, and moving to the first', async () => {
    const fetch = stubItemWithSubitem()
    const { screen } = await renderRoute(
      '/business-items/widget-1/subitems/~/new',
    )

    await screen.getByRole('textbox', { name: 'Name' }).fill('March delivery')
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(screen.getByRole('textbox', { name: 'Canonical ID' }))
      .toHaveFocus()
    await expectError(screen, 'Canonical ID', 'Enter a canonical ID.')
    await expectError(screen, 'Year', 'Enter a year.')
    await expect
      .element(screen.getByText('Choose a month.', { exact: true }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .not.toHaveAttribute('aria-invalid')
    await expectNoAccessibilityViolations(screen.container)
    expect(requestsTo(fetch, CREATE_SUBITEM)).toEqual([])
  })

  it('saves what the user entered, with its year and month, then shows the subitem', async () => {
    const fetch = stubItemWithSubitem({
      [CREATE_SUBITEM]: () => Response.json(SUBITEM, { status: 201 }),
    })
    const { screen, router } = await renderRoute(
      '/business-items/widget-1/subitems/~/new',
    )

    await fillInEverything(screen)
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'March delivery' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe(
      '/business-items/widget-1/subitems/march-delivery',
    )
    const [saved] = requestsTo(fetch, CREATE_SUBITEM)
    expect(saved?.headers.get('X-XSRF-TOKEN')).toBe(ANTIFORGERY_TOKEN)
    expect(await saved?.json()).toEqual({
      canonicalId: 'march-delivery',
      name: 'March delivery',
      month: '2027-03',
      draft: false,
    })
  })

  it('shows what the API refused by its field, such as a month that another subitem has', async () => {
    stubItemWithSubitem({
      [CREATE_SUBITEM]: () =>
        problem(400, 'badRequest', {
          errors: {
            canonicalId: ['Taken.'],
            month: ['Taken.'],
          },
          errorCodes: { canonicalId: ['taken'], month: ['taken'] },
        }),
    })
    const { screen, router } = await renderRoute(
      '/business-items/widget-1/subitems/~/new',
    )

    await fillInEverything(screen)
    await screen.getByRole('button', { name: 'Save' }).click()

    await expectError(
      screen,
      'Canonical ID',
      'Another subitem of this business item has this canonical ID.',
    )
    await expect
      .element(
        screen.getByText(
          'Another subitem of this business item has this month.',
          { exact: true },
        ),
      )
      .toBeVisible()
    expect(router.state.location.pathname).toBe(
      '/business-items/widget-1/subitems/~/new',
    )
  })
})

describe('a subitem’s page', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows each of its values, with its month in the user’s locale, found by its canonical ID', async () => {
    const fetch = stubItemWithSubitem()
    const { screen } = await renderRoute(
      '/business-items/widget-1/subitems/March-Delivery',
    )

    await expect
      .element(screen.getByRole('heading', { name: 'March delivery' }))
      .toBeVisible()
    await expect.element(screen.getByText('march-delivery')).toBeVisible()
    await expect.element(screen.getByText('March 2027')).toBeVisible()
    await expect
      .element(screen.getByText(/, on iPhone · Safari$/).first())
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
    const [request] = requestsTo(fetch, LIST_SUBITEMS)
    expect(new URL(request?.url ?? '').searchParams.get('canonicalId')).toBe(
      'March-Delivery',
    )
  })

  it.each([
    ['a draft', DRAFT, `/business-items/~/drafts/${ITEM.id}`],
    ['in the trash', TRASHED, `/business-items/~/trash/${ITEM.id}`],
  ])(
    'shows the subitem of a business item that’s %s, under its address, with a link back to it',
    async (_, item, address) => {
      stubItemWithSubitem({ [GET_ITEM]: () => Response.json(item) })
      const { screen, router } = await renderRoute(
        `${address}/subitems/march-delivery`,
      )

      await expect
        .element(screen.getByRole('heading', { name: 'March delivery' }))
        .toBeVisible()
      await screen.getByRole('link', { name: 'Widget' }).click()

      await expect.poll(() => router.state.location.pathname).toBe(address)
    },
  )

  it('puts Edit and Delete on its heading’s line, at its end, on a wide screen', async () => {
    await page.viewport(1280, 800)
    stubItemWithSubitem()
    const { screen } = await renderRoute(
      '/business-items/widget-1/subitems/march-delivery',
    )

    const heading = screen.getByRole('heading', { name: 'March delivery' })
    await expect.element(heading).toBeVisible()
    expectOnTheLineAfter(heading, [
      screen.getByRole('button', { name: 'Edit' }),
      screen.getByRole('button', { name: 'Delete' }),
    ])
  })

  it('says when the business item has no subitem with the canonical ID', async () => {
    stubItemWithSubitem({ [LIST_SUBITEMS]: () => subitems() })
    const { screen } = await renderRoute(
      '/business-items/widget-1/subitems/april-delivery',
    )

    await expect
      .element(screen.getByRole('heading', { name: 'Subitem not found' }))
      .toBeVisible()
    await expect
      .element(
        screen.getByText(
          'This business item has no subitem with the canonical ID april-delivery.',
        ),
      )
      .toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: 'Widget' }))
      .toBeVisible()
  })

  it('says when the business item isn’t found, as its own page does', async () => {
    stubItemWithSubitem({ [LIST_ITEMS]: () => businessItems() })
    const { screen } = await renderRoute(
      '/business-items/widget-1/subitems/march-delivery',
    )

    await expect
      .element(screen.getByRole('heading', { name: 'Business item not found' }))
      .toBeVisible()
  })
})

describe('a business item’s subitems', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    ['finished', ITEM, '/business-items/widget-1'],
    ['draft', DRAFT, `/business-items/~/drafts/${ITEM.id}`],
    ['trashed', TRASHED, `/business-items/~/trash/${ITEM.id}`],
  ])(
    'are listed on a %s business item’s page, by month, each linked to its page under the address',
    async (_, item, address) => {
      const fetch = stubItemWithSubitem({
        [LIST_ITEMS]: () => businessItems(item),
        [GET_ITEM]: () => Response.json(item),
        [LIST_SUBITEMS]: () => subitems(SUBITEM, APRIL),
      })
      const { screen, router } = await renderRoute(address)

      const list = screen.getByRole('grid', { name: 'Subitems' })
      await expect
        .element(list.getByRole('rowheader', { name: 'march-delivery' }))
        .toBeVisible()
      await expect
        .element(list.getByRole('row', { name: /^april-delivery/ }))
        .toHaveTextContent('april-deliveryApril deliveryApril 2027')
      await expect
        .element(screen.getByRole('status').filter({ hasText: 'shown' }))
        .toHaveTextContent('2 subitems shown.')
      await expectNoAccessibilityViolations(screen.container)
      const [request] = requestsTo(fetch, LIST_SUBITEMS)
      expect([...new URL(request?.url ?? '').searchParams]).toEqual([])

      await list.getByRole('link', { name: 'march-delivery' }).click()

      await expect
        .element(screen.getByRole('heading', { name: 'March delivery' }))
        .toBeVisible()
      expect(router.state.location.pathname).toBe(
        `${address}/subitems/march-delivery`,
      )
    },
  )

  it('opens a subitem from anywhere in its row', async () => {
    stubItemWithSubitem({ [LIST_SUBITEMS]: () => subitems(SUBITEM, APRIL) })
    const { screen, router } = await renderRoute('/business-items/widget-1')

    await screen
      .getByRole('grid', { name: 'Subitems' })
      .getByRole('gridcell', { name: 'April 2027' })
      .click()

    await expect
      .poll(() => router.state.location.pathname)
      .toBe('/business-items/widget-1/subitems/april-delivery')
  })

  it('says when there are none, and offers adding one', async () => {
    stubItemWithSubitem({ [LIST_SUBITEMS]: () => subitems() })
    const { screen } = await renderRoute('/business-items/widget-1')

    await expect
      .element(screen.getByText('This business item has no subitems.'))
      .toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: 'Add a subitem' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('grid', { name: 'Subitems' }))
      .not.toBeInTheDocument()
  })

  it('says when there are none in the trash, without offering to add one', async () => {
    stubItemWithSubitem({
      [GET_ITEM]: () => Response.json(TRASHED),
      [LIST_SUBITEMS]: () => subitems(),
    })
    const { screen } = await renderRoute(`/business-items/~/trash/${ITEM.id}`)

    await expect
      .element(screen.getByText('This business item has no subitems.'))
      .toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: 'Add a subitem' }))
      .not.toBeInTheDocument()
  })

  it('loads more, a page at a time, from the cursor that the last page ended with', async () => {
    const fetch = stubItemWithSubitem({
      [LIST_SUBITEMS]: (request) =>
        new URL(request.url).searchParams.get('cursor') === 'after-march'
          ? subitems(APRIL)
          : subitemPage([SUBITEM], 'after-march'),
    })
    const { screen } = await renderRoute('/business-items/widget-1')
    const status = screen.getByRole('status').filter({ hasText: 'shown' })
    await expect
      .element(status)
      .toHaveTextContent('1 subitem shown. There are more to load.')

    await screen.getByRole('button', { name: 'Load more subitems' }).click()

    await expect
      .element(screen.getByRole('rowheader', { name: 'april-delivery' }))
      .toBeVisible()
    await expect.element(status).toHaveTextContent('2 subitems shown.')
    // The button is gone, so the focus moves to what says so.
    await expect.element(status).toHaveFocus()
    await expect
      .element(screen.getByRole('button', { name: 'Load more subitems' }))
      .not.toBeInTheDocument()
    expect(
      requestsTo(fetch, LIST_SUBITEMS).map((request) =>
        new URL(request.url).searchParams.get('cursor'),
      ),
    ).toEqual([null, 'after-march'])
  })

  it('says when they can’t be loaded, and tries again', async () => {
    let fails = true
    stubItemWithSubitem({
      [LIST_SUBITEMS]: () =>
        fails ? problem(500, 'serverError') : subitems(SUBITEM),
    })
    const { screen } = await renderRoute('/business-items/widget-1')

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        "We couldn't load this business item's subitems. Please try again in a moment.",
      )
    await expect
      .element(screen.getByRole('heading', { name: 'Widget', level: 1 }))
      .toBeVisible()
    fails = false
    await screen.getByRole('button', { name: 'Try again' }).click()

    await expect
      .element(screen.getByRole('rowheader', { name: 'march-delivery' }))
      .toBeVisible()
  })

  it('lists one that the user added, once they go back to the business item', async () => {
    let added = false
    stubItemWithSubitem({
      [LIST_SUBITEMS]: (request) =>
        new URL(request.url).searchParams.has('canonicalId') || added
          ? subitems(SUBITEM)
          : subitems(),
      [CREATE_SUBITEM]: () => {
        added = true
        return Response.json(SUBITEM, { status: 201 })
      },
    })
    const { screen } = await renderRoute('/business-items/widget-1')
    await expect
      .element(screen.getByText('This business item has no subitems.'))
      .toBeVisible()
    await screen.getByRole('link', { name: 'Add a subitem' }).click()
    await fillInEverything(screen)
    await screen.getByRole('button', { name: 'Save' }).click()
    await expect
      .element(screen.getByRole('heading', { name: 'March delivery' }))
      .toBeVisible()

    await screen.getByRole('link', { name: 'Widget' }).click()

    await expect
      .element(screen.getByRole('rowheader', { name: 'march-delivery' }))
      .toBeVisible()
  })
})

async function fillInEverything(screen: Screen) {
  await screen
    .getByRole('textbox', { name: 'Canonical ID' })
    .fill('march-delivery')
  await screen.getByRole('textbox', { name: 'Name' }).fill('March delivery')
  await screen.getByRole('button', { name: /Month/ }).click()
  await page.getByRole('option', { name: 'March' }).click()
  await screen.getByRole('textbox', { name: 'Year' }).fill('2027')
}

async function expectError(screen: Screen, name: string, message: string) {
  const field = screen.getByRole('textbox', { name })
  await expect.element(field).toHaveAttribute('aria-invalid', 'true')
  await expect
    .element(field)
    .toHaveAccessibleDescription(new RegExp(escape(message)))
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
