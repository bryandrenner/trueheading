import { expectNoAccessibilityViolations } from '@workspace/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import type { BusinessItem } from '../src/business-items/business-item.ts'
import { expectOnTheLineAfter } from './support/layout.ts'
import { renderRoute } from './support/render-route.tsx'
import {
  badGateway,
  businessItemPage,
  businessItems,
  ITEM,
  requestsTo,
  stubApi,
} from './support/stub-api.ts'

const LIST = 'GET /api/business-items'

const SECOND: BusinessItem = {
  ...ITEM,
  id: '0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e31',
  canonicalId: 'widget-2',
  name: 'Second widget',
}

type Screen = Awaited<ReturnType<typeof renderRoute>>['screen']

// What the page asked the API for last.
function lastQuery(fetch: ReturnType<typeof stubApi>) {
  const request = requestsTo(fetch, LIST).at(-1)
  return Object.fromEntries(new URL(request?.url ?? '').searchParams)
}

// Named for how many filters apply, such as "Filters (2 applied)".
function filtersToggle(screen: Screen) {
  return screen.getByRole('button', { name: /^Filters/ })
}

// The filters start collapsed, behind their toggle.
async function openFilters(screen: Screen) {
  await filtersToggle(screen).click()
}

// Rather than Apply and close.
function applyButton(screen: Screen) {
  return screen.getByRole('button', { name: 'Apply', exact: true })
}

describe('the list of BusinessItems', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  // The API leaves out drafts, unless it's asked for them.
  it('shows each finished item in a table, linked to its page', async () => {
    const fetch = stubApi({ [LIST]: () => businessItems(ITEM, SECOND) })

    const { screen } = await renderRoute('/business-items')

    await expect
      .element(screen.getByRole('grid', { name: 'Business items' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: 'widget-1' }))
      .toHaveAttribute('href', '/business-items/widget-1')
    const row = screen.getByRole('row').filter({ hasText: 'widget-2' })
    await expect.element(row.getByText('Second widget')).toBeVisible()
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('2 business items shown.')
    expect(lastQuery(fetch)).toEqual({})
    await expectNoAccessibilityViolations(screen.container)
  })

  it('opens an item from anywhere in its row', async () => {
    stubApi({ [LIST]: () => businessItems(ITEM, SECOND) })
    const { screen, router } = await renderRoute('/business-items')

    await screen.getByRole('gridcell', { name: 'Second widget' }).click()

    await expect
      .poll(() => router.state.location.pathname)
      .toBe('/business-items/widget-2')
  })

  it('links to the drafts and the trash', async () => {
    stubApi({ [LIST]: () => businessItems(ITEM) })

    const { screen } = await renderRoute('/business-items')

    await expect
      .element(screen.getByRole('link', { name: 'Drafts' }))
      .toHaveAttribute('href', '/business-items/~/drafts')
    await expect
      .element(screen.getByRole('link', { name: 'Trash' }))
      .toHaveAttribute('href', '/business-items/~/trash')
  })

  it('offers to add an item when there are none', async () => {
    stubApi({ [LIST]: () => businessItems() })

    const { screen } = await renderRoute('/business-items')

    await expect
      .element(screen.getByText('You have no finished business items yet.'))
      .toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: 'Add a business item' }))
      .toHaveAttribute('href', '/business-items/~/new')
    await expectNoAccessibilityViolations(screen.container)
  })

  it('says that no item matches the filters, and clears them', async () => {
    const fetch = stubApi({
      [LIST]: (request) =>
        new URL(request.url).searchParams.has('tier')
          ? businessItems()
          : businessItems(ITEM),
    })
    const { screen, router } = await renderRoute(
      '/business-items?tier=A&sort=-name',
    )
    await expect
      .element(screen.getByText('No business items match these filters.'))
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)

    await screen.getByRole('button', { name: 'Clear filters' }).click()

    await expect
      .element(screen.getByRole('link', { name: 'widget-1' }))
      .toBeVisible()
    expect(lastQuery(fetch)).toEqual({ sort: '-name' })
    expect(router.state.location.search).toEqual({ sort: '-name' })
    // The button that had the focus is gone.
    await expect.element(filtersToggle(screen)).toHaveFocus()
    await expect
      .element(screen.getByRole('button', { name: 'Clear filters' }))
      .not.toBeInTheDocument()
    await openFilters(screen)
    await expect
      .element(screen.getByRole('radio', { name: 'Any' }))
      .toBeChecked()
  })

  it('starts with the filters collapsed, and shows each that applies', async () => {
    stubApi({ [LIST]: () => businessItems(ITEM) })

    const { screen } = await renderRoute(
      '/business-items?tier=B&startFrom=2026-01-31',
    )

    const toggle = filtersToggle(screen)
    await expect.element(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect.element(toggle).toHaveAccessibleName('Filters (2 applied)')
    expect(screen.getByRole('radiogroup', { name: 'Tier' }).all()).toHaveLength(
      0,
    )
    const applied = screen.getByRole('grid', { name: 'Applied filters' })
    await expect
      .element(applied.getByRole('row', { name: 'Tier: B' }))
      .toBeVisible()
    await expect
      .element(
        applied.getByRole('row', { name: 'Starts on or after: Jan 31, 2026' }),
      )
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)

    await toggle.click()

    await expect.element(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect
      .element(screen.getByRole('radio', { name: 'B', exact: true }))
      .toBeChecked()
    await expectNoAccessibilityViolations(screen.container)
  })

  it('puts Clear filters beside the toggle, before the applied filters', async () => {
    await page.viewport(1280, 800)
    stubApi({ [LIST]: () => businessItems(ITEM) })

    const { screen } = await renderRoute('/business-items?tier=B')

    const clear = screen.getByRole('button', { name: 'Clear filters' })
    await expect.element(clear).toBeVisible()
    expectOnTheLineAfter(filtersToggle(screen), [clear])
    expectOnTheLineAfter(clear, [
      screen.getByRole('grid', { name: 'Applied filters' }),
    ])
  })

  it('removes one filter at a time, keeping the others and the sort', async () => {
    const fetch = stubApi({ [LIST]: () => businessItems(ITEM) })
    const { screen, router } = await renderRoute(
      '/business-items?sort=-name&tier=B&startFrom=2026-01-31',
    )

    await screen.getByRole('button', { name: 'Remove Tier: B' }).click()

    await vi.waitFor(() => {
      expect(lastQuery(fetch)).toEqual({
        sort: '-name',
        startFrom: new Date(2026, 0, 31).toISOString(),
      })
    })
    expect(router.state.location.search).toEqual({
      sort: '-name',
      startFrom: '2026-01-31',
    })
    await expect
      .element(filtersToggle(screen))
      .toHaveAccessibleName('Filters (1 applied)')
    const startFrom = screen.getByRole('row', {
      name: 'Starts on or after: Jan 31, 2026',
    })
    await expect.element(startFrom).toHaveFocus()

    await screen
      .getByRole('button', { name: 'Remove Starts on or after: Jan 31, 2026' })
      .click()

    await vi.waitFor(() => {
      expect(lastQuery(fetch)).toEqual({ sort: '-name' })
    })
    expect(router.state.location.search).toEqual({ sort: '-name' })
    await expect
      .element(screen.getByRole('grid', { name: 'Applied filters' }))
      .not.toBeInTheDocument()
    // The tag that had the focus is gone.
    await expect.element(filtersToggle(screen)).toHaveFocus()
    await expect.element(filtersToggle(screen)).toHaveAccessibleName('Filters')
  })

  it('doesn’t say that there are none while clearing filters that matched none', async () => {
    stubApi({
      [LIST]: (request) =>
        new URL(request.url).searchParams.has('tier')
          ? businessItems()
          : new Promise(() => undefined),
    })
    const { screen } = await renderRoute('/business-items?tier=A')
    await expect
      .element(screen.getByText('No business items match these filters.'))
      .toBeVisible()

    await screen.getByRole('button', { name: 'Clear filters' }).click()

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Loading your business items…')
    expect(
      screen.getByText('You have no finished business items yet.').all(),
    ).toHaveLength(0)
  })

  it('sorts by a column, then reverses it, keeping each in the URL', async () => {
    const fetch = stubApi({ [LIST]: () => businessItems(ITEM) })
    const { screen, router } = await renderRoute('/business-items?tier=B')
    const name = screen.getByRole('columnheader', { name: 'Name' })
    await expect
      .element(screen.getByRole('columnheader', { name: 'Canonical ID' }))
      .toHaveAttribute('aria-sort', 'ascending')

    await name.click()

    await expect.element(name).toHaveAttribute('aria-sort', 'ascending')
    await vi.waitFor(() => {
      expect(lastQuery(fetch)).toEqual({ tier: 'B', sort: 'name' })
    })
    expect(router.state.location.search).toEqual({ tier: 'B', sort: 'name' })

    await name.click()

    await expect.element(name).toHaveAttribute('aria-sort', 'descending')
    await vi.waitFor(() => {
      expect(lastQuery(fetch)).toEqual({ tier: 'B', sort: '-name' })
    })
  })

  it('can be sorted by each column', async () => {
    stubApi({ [LIST]: () => businessItems(ITEM) })
    const { screen } = await renderRoute('/business-items')

    for (const name of [
      'Canonical ID',
      'Name',
      'Start',
      'End',
      'Measure',
      'Rank',
      'Tier',
    ]) {
      await expect
        .element(screen.getByRole('columnheader', { name }))
        .toHaveAttribute('aria-sort')
    }
  })

  it('filters by what’s chosen, once applied, keeping it in the URL', async () => {
    const fetch = stubApi({ [LIST]: () => businessItems(ITEM) })
    const { screen, router } = await renderRoute('/business-items')
    await expect
      .element(screen.getByRole('link', { name: 'widget-1' }))
      .toBeVisible()
    await openFilters(screen)

    await screen
      .getByRole('radiogroup', { name: 'Tier' })
      .getByText('B', { exact: true })
      .click()
    expect(requestsTo(fetch, LIST)).toHaveLength(1)
    await applyButton(screen).click()

    await vi.waitFor(() => {
      expect(lastQuery(fetch)).toEqual({ tier: 'B' })
    })
    expect(router.state.location.search).toEqual({ tier: 'B' })
    await expect.element(applyButton(screen)).toHaveFocus()
    await expect
      .element(filtersToggle(screen))
      .toHaveAttribute('aria-expanded', 'true')
  })

  it('applies a date on Enter, keeping the filters open', async () => {
    const fetch = stubApi({ [LIST]: () => businessItems(ITEM) })
    const { screen, router } = await renderRoute('/business-items')
    await openFilters(screen)
    await screen
      .getByRole('spinbutton', { name: /^month, Starts on or after/ })
      .click()
    await userEvent.keyboard('01312026')

    await userEvent.keyboard('{Enter}')

    await vi.waitFor(() => {
      expect(router.state.location.search).toEqual({ startFrom: '2026-01-31' })
    })
    expect(lastQuery(fetch)).toEqual({
      startFrom: new Date(2026, 0, 31).toISOString(),
    })
    await expect
      .element(filtersToggle(screen))
      .toHaveAttribute('aria-expanded', 'true')
  })

  it('applies what’s chosen, and closes the filters, when asked', async () => {
    const fetch = stubApi({ [LIST]: () => businessItems(ITEM) })
    const { screen, router } = await renderRoute('/business-items?sort=-name')
    await openFilters(screen)
    await screen
      .getByRole('radiogroup', { name: 'Tier' })
      .getByText('B', { exact: true })
      .click()

    await screen.getByRole('button', { name: 'Apply and close' }).click()

    await vi.waitFor(() => {
      expect(lastQuery(fetch)).toEqual({ sort: '-name', tier: 'B' })
    })
    expect(router.state.location.search).toEqual({ sort: '-name', tier: 'B' })
    const toggle = filtersToggle(screen)
    await expect.element(toggle).toHaveAttribute('aria-expanded', 'false')
    // The button that had the focus is hidden.
    await expect.element(toggle).toHaveFocus()
    expect(screen.getByRole('radiogroup', { name: 'Tier' }).all()).toHaveLength(
      0,
    )
    await expect
      .element(screen.getByRole('row', { name: 'Tier: B' }))
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
  })

  it('keeps what’s chosen, and not yet applied, while sorting', async () => {
    stubApi({ [LIST]: () => businessItems(ITEM) })
    const { screen, router } = await renderRoute('/business-items')
    await openFilters(screen)
    await screen
      .getByRole('radiogroup', { name: 'Tier' })
      .getByText('B', { exact: true })
      .click()

    await screen.getByRole('columnheader', { name: 'Name' }).click()

    await vi.waitFor(() => {
      expect(router.state.location.search).toEqual({ sort: 'name' })
    })
    await expect
      .element(screen.getByRole('radio', { name: 'B', exact: true }))
      .toBeChecked()
  })

  it('shows the filters that the URL goes back to', async () => {
    stubApi({ [LIST]: () => businessItems(ITEM) })
    const { screen, router } = await renderRoute('/business-items?tier=A')
    await openFilters(screen)
    await screen
      .getByRole('radiogroup', { name: 'Tier' })
      .getByText('B', { exact: true })
      .click()
    await applyButton(screen).click()
    await vi.waitFor(() => {
      expect(router.state.location.search).toEqual({ tier: 'B' })
    })

    router.history.back()

    await expect
      .element(screen.getByRole('radio', { name: 'A', exact: true }))
      .toBeChecked()
  })

  // Its draft filter, from a link made before drafts had a list of their own, is left out.
  it('shows the view that the URL keeps', async () => {
    const fetch = stubApi({ [LIST]: () => businessItems(ITEM) })

    const { screen } = await renderRoute(
      '/business-items?sort=-start&tier=C&draft=true&startFrom=2026-01-31&startTo=2026-02-28',
    )

    await expect
      .element(screen.getByRole('columnheader', { name: 'Start' }))
      .toHaveAttribute('aria-sort', 'descending')
    await openFilters(screen)
    await expect
      .element(screen.getByRole('radio', { name: 'C', exact: true }))
      .toBeChecked()
    await expect
      .element(
        screen.getByRole('spinbutton', { name: /^day, Starts on or after/ }),
      )
      .toHaveTextContent('31')
    await expect
      .element(
        screen.getByRole('spinbutton', { name: /^day, Starts on or before/ }),
      )
      .toHaveTextContent('28')
    expect(lastQuery(fetch)).toEqual({
      sort: '-start',
      tier: 'C',
      // In the browser's time zone, through the end of the last day.
      startFrom: new Date(2026, 0, 31).toISOString(),
      startBefore: new Date(2026, 2, 1).toISOString(),
    })
  })

  it('loads more from where the page ended, until there are no more', async () => {
    const fetch = stubApi({
      [LIST]: (request) =>
        new URL(request.url).searchParams.has('cursor')
          ? businessItems(SECOND)
          : businessItemPage([ITEM], 'the-cursor'),
    })
    const { screen } = await renderRoute('/business-items?sort=name')
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('1 business item shown. There are more to load.')

    await screen.getByRole('button', { name: 'Load more' }).click()

    await expect
      .element(screen.getByRole('link', { name: 'widget-2' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: 'widget-1' }))
      .toBeVisible()
    expect(lastQuery(fetch)).toEqual({ sort: 'name', cursor: 'the-cursor' })
    await expect
      .element(screen.getByRole('button', { name: 'Load more' }))
      .not.toBeInTheDocument()
    // The button that had the focus is gone.
    await expect.element(screen.getByRole('status')).toHaveFocus()
    await expectNoAccessibilityViolations(screen.container)
  })

  it('keeps what it shows when loading more fails, and tries again when asked', async () => {
    let more = badGateway
    stubApi({
      [LIST]: (request) =>
        new URL(request.url).searchParams.has('cursor')
          ? more()
          : businessItemPage([ITEM], 'the-cursor'),
    })
    const { screen } = await renderRoute('/business-items')

    await screen.getByRole('button', { name: 'Load more' }).click()

    await expect.element(screen.getByRole('alert')).toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: 'widget-1' }))
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)

    more = () => businessItems(SECOND)
    await screen.getByRole('button', { name: 'Load more' }).click()

    await expect
      .element(screen.getByRole('link', { name: 'widget-2' }))
      .toBeVisible()
    await expect.element(screen.getByRole('alert')).not.toBeInTheDocument()
  })

  it('alerts the user, and tries again when asked, when the API fails', async () => {
    let respond = badGateway
    stubApi({ [LIST]: () => respond() })
    const { screen } = await renderRoute('/business-items')
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        "We couldn't load your business items. Please try again in a moment.",
      )
    await expectNoAccessibilityViolations(screen.container)

    respond = () => businessItems(ITEM)
    await screen.getByRole('button', { name: 'Try again' }).click()

    await expect
      .element(screen.getByRole('link', { name: 'widget-1' }))
      .toBeVisible()
  })

  it('says that the items are loading until the API answers', async () => {
    stubApi({ [LIST]: () => new Promise(() => undefined) })

    const { screen } = await renderRoute('/business-items')

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Loading your business items…')
    await expectNoAccessibilityViolations(screen.container)
  })
})
