import { expectNoAccessibilityViolations } from '@workspace/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import type { BusinessItem } from '../src/business-items/business-item.ts'
import type { Subitem } from '../src/subitems/subitem.ts'
import { renderRoute } from './support/render-route.tsx'
import {
  businessItems,
  ITEM,
  problem,
  requestsTo,
  type Routes,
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
const SUBITEM_PATH = `/api/business-items/${ITEM.id}/subitems/${SUBITEM.id}`
const GET_SUBITEM = `GET ${SUBITEM_PATH}`
const PUT_SUBITEM = `PUT ${SUBITEM_PATH}`

const ITEM_PAGE = '/business-items/widget-1'
const DRAFTS_PAGE = `${ITEM_PAGE}/subitems/~/drafts`
const DRAFT_PAGE = `${DRAFTS_PAGE}/${SUBITEM.id}`

const DRAFT_ITEM: BusinessItem = { ...ITEM, draft: true }
const TRASHED_ITEM: BusinessItem = {
  ...ITEM,
  deletedAt: '2026-12-15T09:00:00+00:00',
}

/** `SUBITEM` as a draft, which leaves out its canonical ID and its month. */
const DRAFT: Subitem = {
  ...SUBITEM,
  draft: true,
  canonicalId: null,
  name: 'Sketch',
  month: null,
  updatedAt: '2026-12-15T14:00:00+00:00',
}

const SECOND_DRAFT: Subitem = {
  ...DRAFT,
  id: '0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e52',
  canonicalId: 'april-delivery',
  name: null,
  month: '2027-04',
  updatedAt: '2026-12-15T13:00:00+00:00',
}

// As the page shows a time, in the browser's time zone and the `en` locale.
const shown = (time: string) =>
  new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(time))

/**
 * Stands in for the API, with `item` at its canonical ID and its ID, `subitem` by its ID,
 * and among its finished subitems, or its drafts, as it is, and each of `routes` as it
 * says.
 */
function stubSubitem(
  subitem: Subitem,
  routes: Routes = {},
  item: BusinessItem = ITEM,
) {
  return stubApi({
    [LIST_ITEMS]: () => businessItems(item),
    [GET_ITEM]: () => Response.json(item),
    [LIST_SUBITEMS]: (request) =>
      new URL(request.url).searchParams.get('draft') === 'true'
        ? subitems(...(subitem.draft ? [subitem] : []))
        : subitems(...(subitem.draft ? [] : [subitem])),
    [GET_SUBITEM]: () => Response.json(subitem),
    ...routes,
  })
}

// By its label, which React Aria lays over its input, as a user clicks it.
async function toggleDraft(screen: Screen) {
  await screen.getByText('Save as a draft', { exact: true }).click()
}

async function chooseMonth(screen: Screen, month: string) {
  await screen.getByRole('button', { name: /Month/ }).click()
  await page.getByRole('option', { name: month }).click()
}

describe('saving a subitem as a draft', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('leaves each field optional', async () => {
    stubSubitem(SUBITEM)
    const { screen } = await renderRoute(`${ITEM_PAGE}/subitems/~/new`)

    await toggleDraft(screen)

    for (const name of ['Canonical ID', 'Name', 'Year']) {
      await expect
        .element(screen.getByRole('textbox', { name }))
        .not.toBeRequired()
    }
    await expectNoAccessibilityViolations(screen.container)
  })

  it('saves what the user entered, leaving out what’s empty, then shows it, marked as a draft, among the drafts', async () => {
    const fetch = stubSubitem(DRAFT, {
      [CREATE_SUBITEM]: () => Response.json(DRAFT, { status: 201 }),
    })
    const { screen, router } = await renderRoute(`${ITEM_PAGE}/subitems/~/new`)

    await toggleDraft(screen)
    await screen.getByRole('textbox', { name: 'Name' }).fill('Sketch')
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'Sketch', level: 1 }))
      .toBeVisible()
    await expect
      .element(screen.getByText('Draft', { exact: true }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe(DRAFT_PAGE)
    const [created] = requestsTo(fetch, CREATE_SUBITEM)
    expect(await created?.json()).toEqual({
      canonicalId: null,
      name: 'Sketch',
      month: null,
      draft: true,
    })
  })

  it('still finds a mistake in what a draft has, sending nothing', async () => {
    const fetch = stubSubitem(DRAFT)
    const { screen } = await renderRoute(`${ITEM_PAGE}/subitems/~/new`)

    await toggleDraft(screen)
    await screen.getByRole('textbox', { name: 'Canonical ID' }).fill('-sketch')
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(screen.getByRole('textbox', { name: 'Canonical ID' }))
      .toHaveAttribute('aria-invalid', 'true')
    expect(requestsTo(fetch, CREATE_SUBITEM)).toEqual([])
  })

  it('requires a year with a month, since they’re one month to the API', async () => {
    const fetch = stubSubitem(DRAFT)
    const { screen } = await renderRoute(`${ITEM_PAGE}/subitems/~/new`)

    await toggleDraft(screen)
    await chooseMonth(screen, 'April')
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(screen.getByRole('textbox', { name: 'Year' }))
      .toHaveAccessibleDescription(/Enter a year\./)
    expect(requestsTo(fetch, CREATE_SUBITEM)).toEqual([])
  })
})

describe('a subitem draft’s page', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows the draft by its ID, marked as one, with what it leaves out as not set', async () => {
    stubSubitem(DRAFT)
    const { screen } = await renderRoute(DRAFT_PAGE)

    await expect
      .element(screen.getByRole('heading', { name: 'Sketch', level: 1 }))
      .toBeVisible()
    await expect
      .element(screen.getByText('Draft', { exact: true }))
      .toBeVisible()
    expect(screen.getByText('Not set').all()).toHaveLength(2)
    await expectNoAccessibilityViolations(screen.container)
  })

  it('names a draft without a name by its canonical ID, or as untitled', async () => {
    stubSubitem({ ...DRAFT, name: null })
    const { screen } = await renderRoute(DRAFT_PAGE)

    await expect
      .element(
        screen.getByRole('heading', { name: 'Untitled draft', level: 1 }),
      )
      .toBeVisible()
  })

  it('leads back to the business item’s subitem drafts, while it’s edited too', async () => {
    stubSubitem(DRAFT)
    const { screen, router } = await renderRoute(DRAFT_PAGE)

    await screen.getByRole('button', { name: 'Edit' }).click()
    await expect
      .element(screen.getByRole('heading', { name: 'Edit Untitled draft' }))
      .toBeVisible()
    await screen.getByRole('link', { name: 'Subitem drafts' }).click()

    await expect.poll(() => router.state.location.pathname).toBe(DRAFTS_PAGE)
  })

  it('goes to a finished subitem’s page, at its canonical ID', async () => {
    stubSubitem(SUBITEM)
    const { screen, router } = await renderRoute(DRAFT_PAGE)

    await expect
      .element(screen.getByRole('heading', { name: 'March delivery' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe(
      `${ITEM_PAGE}/subitems/march-delivery`,
    )
  })

  it('says when the business item has no subitem with the ID', async () => {
    stubSubitem(DRAFT, { [GET_SUBITEM]: () => problem(404, 'notFound') })
    const { screen } = await renderRoute(DRAFT_PAGE)

    await expect
      .element(screen.getByRole('heading', { name: 'Subitem not found' }))
      .toBeVisible()
    await expect
      .element(
        screen.getByText('This business item has no subitem with this ID.'),
      )
      .toBeVisible()
  })

  it('edits its canonical ID, and finishes it, then goes to its page at its canonical ID', async () => {
    const finished: Subitem = {
      ...SUBITEM,
      canonicalId: 'sketch',
      name: 'Sketch',
      month: '2027-04',
      version: 2,
    }
    const fetch = stubSubitem(DRAFT, {
      [PUT_SUBITEM]: () => Response.json(finished),
    })
    const { screen, router } = await renderRoute(DRAFT_PAGE)

    await screen.getByRole('button', { name: 'Edit' }).click()
    await toggleDraft(screen)
    await screen.getByRole('textbox', { name: 'Canonical ID' }).fill('sketch')
    await chooseMonth(screen, 'April')
    await screen.getByRole('textbox', { name: 'Year' }).fill('2027')
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .poll(() => router.state.location.pathname)
      .toBe(`${ITEM_PAGE}/subitems/sketch`)
    await expect
      .element(screen.getByRole('heading', { name: 'Sketch', level: 1 }))
      .toBeVisible()
    expect(screen.getByText('Draft', { exact: true }).all()).toHaveLength(0)
    const [saved] = requestsTo(fetch, PUT_SUBITEM)
    expect(await saved?.json()).toEqual({
      canonicalId: 'sketch',
      name: 'Sketch',
      month: '2027-04',
      draft: false,
    })
  })

  it('shows what finishing it was refused by its field, such as a month that another subitem has', async () => {
    stubSubitem(
      { ...DRAFT, canonicalId: 'sketch', month: '2027-03' },
      {
        [PUT_SUBITEM]: () =>
          problem(400, 'validationFailed', {
            errors: { month: ['Another subitem has this month.'] },
            errorCodes: { month: ['taken'] },
          }),
      },
    )
    const { screen } = await renderRoute(DRAFT_PAGE)

    await screen.getByRole('button', { name: 'Edit' }).click()
    await toggleDraft(screen)
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(screen.getByRole('button', { name: /Month/ }))
      .toHaveAccessibleDescription(
        /Another subitem of this business item has this month\./,
      )
  })

  it('isn’t editable under a business item in the trash', async () => {
    stubSubitem(DRAFT, {}, TRASHED_ITEM)
    const { screen } = await renderRoute(
      `/business-items/~/trash/${ITEM.id}/subitems/~/drafts/${SUBITEM.id}`,
    )

    await expect
      .element(screen.getByRole('heading', { name: 'Sketch', level: 1 }))
      .toBeVisible()
    expect(screen.getByRole('button', { name: 'Edit' }).all()).toHaveLength(0)
  })
})

describe('saving a finished subitem as a draft', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('keeps its canonical ID, then goes to its page among the drafts', async () => {
    const asDraft: Subitem = { ...SUBITEM, draft: true, version: 2 }
    const fetch = stubSubitem(SUBITEM, {
      [PUT_SUBITEM]: () => Response.json(asDraft),
    })
    const { screen, router } = await renderRoute(
      `${ITEM_PAGE}/subitems/march-delivery`,
    )

    await screen.getByRole('button', { name: 'Edit' }).click()
    await toggleDraft(screen)
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect.poll(() => router.state.location.pathname).toBe(DRAFT_PAGE)
    await expect
      .element(screen.getByText('Draft', { exact: true }))
      .toBeVisible()
    const [saved] = requestsTo(fetch, PUT_SUBITEM)
    expect(await saved?.json()).toEqual({
      name: 'March delivery',
      month: '2027-03',
      draft: true,
    })
  })
})

describe('a business item’s subitem drafts', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    ['finished', ITEM, ITEM_PAGE],
    ['draft', DRAFT_ITEM, `/business-items/~/drafts/${ITEM.id}`],
    ['trashed', TRASHED_ITEM, `/business-items/~/trash/${ITEM.id}`],
  ])(
    'are linked from a %s business item’s page, under its address',
    async (_, item, address) => {
      stubSubitem(DRAFT, {}, item)
      const { screen, router } = await renderRoute(address)

      await screen.getByRole('link', { name: 'Subitem drafts' }).click()

      await expect
        .element(screen.getByRole('heading', { name: 'Subitem drafts' }))
        .toBeVisible()
      expect(router.state.location.pathname).toBe(
        `${address}/subitems/~/drafts`,
      )
    },
  )

  it('are linked as Drafts, named apart from a draft business item’s own Drafts link', async () => {
    stubSubitem(DRAFT, {}, DRAFT_ITEM)
    const { screen } = await renderRoute(`/business-items/~/drafts/${ITEM.id}`)

    await expect
      .element(screen.getByRole('link', { name: 'Subitem drafts' }))
      .toHaveTextContent('Drafts')
    // The back link to the business items' drafts, alone.
    await expect
      .element(screen.getByRole('link', { name: 'Drafts' }))
      .toHaveAttribute('href', '/business-items/~/drafts')
  })

  it('lists each, with the latest changed first, linked to its page by its ID', async () => {
    const fetch = stubSubitem(DRAFT, {
      [LIST_SUBITEMS]: () => subitems(DRAFT, SECOND_DRAFT),
    })
    const { screen, router } = await renderRoute(DRAFTS_PAGE)

    const table = screen.getByRole('grid', { name: 'Subitem drafts' })
    await expect.element(table).toBeVisible()
    const rows = table.getByRole('row')
    await expect
      .element(rows.nth(1))
      .toHaveTextContent(`Untitled draftSketchNot set${shown(DRAFT.updatedAt)}`)
    await expect
      .element(rows.nth(2))
      .toHaveTextContent(
        `april-deliveryNot setApril 2027${shown(SECOND_DRAFT.updatedAt)}`,
      )
    await expectNoAccessibilityViolations(screen.container)
    const [request] = requestsTo(fetch, LIST_SUBITEMS)
    expect(
      Object.fromEntries(new URL(request?.url ?? '').searchParams),
    ).toEqual({ draft: 'true', sort: '-updatedAt' })

    await table.getByRole('link', { name: 'Untitled draft' }).click()

    await expect.poll(() => router.state.location.pathname).toBe(DRAFT_PAGE)
  })

  it('says when there are none', async () => {
    stubSubitem(SUBITEM)
    const { screen } = await renderRoute(DRAFTS_PAGE)

    await expect
      .element(screen.getByText('This business item has no subitem drafts.'))
      .toBeVisible()
  })

  it('loads more from where the page ended', async () => {
    const fetch = stubSubitem(DRAFT, {
      [LIST_SUBITEMS]: (request) =>
        new URL(request.url).searchParams.has('cursor')
          ? subitems(SECOND_DRAFT)
          : subitemPage([DRAFT], 'next'),
    })
    const { screen } = await renderRoute(DRAFTS_PAGE)

    await screen.getByRole('button', { name: 'Load more drafts' }).click()

    await expect
      .element(screen.getByRole('link', { name: 'april-delivery' }))
      .toBeVisible()
    const cursors = requestsTo(fetch, LIST_SUBITEMS).map((request) =>
      new URL(request.url).searchParams.get('cursor'),
    )
    expect(cursors).toEqual([null, 'next'])
  })

  it('leaves drafts out of the business item’s finished subitems', async () => {
    const fetch = stubSubitem(SUBITEM)
    const { screen } = await renderRoute(ITEM_PAGE)

    await expect
      .element(screen.getByRole('link', { name: 'march-delivery' }))
      .toBeVisible()
    const [request] = requestsTo(fetch, LIST_SUBITEMS)
    expect(new URL(request?.url ?? '').searchParams.has('draft')).toBe(false)
  })
})
