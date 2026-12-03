import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BusinessItem } from '../src/business-item-form.ts'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import { renderRoute } from './support/render-route.tsx'
import {
  badGateway,
  businessItemPage,
  businessItems,
  ITEM,
  me,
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

const DRAFT: BusinessItem = {
  ...ITEM,
  id: '0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e32',
  canonicalId: 'sketch',
  draft: true,
  name: null,
  start: null,
  end: null,
  measure: null,
  rank: null,
  tier: null,
  notes: null,
}

// What the page asked the API for last.
function lastQuery(fetch: ReturnType<typeof stubApi>) {
  const request = requestsTo(fetch, LIST).at(-1)
  return Object.fromEntries(new URL(request?.url ?? '').searchParams)
}

describe('the list of BusinessItems', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('is offered on the landing view', async () => {
    stubApi({
      'GET /api/internal/me': () => me(),
      [LIST]: () => businessItems(ITEM),
    })
    const { screen, router } = await renderRoute('/')

    await screen.getByRole('link', { name: 'Business items' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'Business items' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/items')
  })

  it('shows each item in a table, linked to its page, and marks drafts in text', async () => {
    const fetch = stubApi({ [LIST]: () => businessItems(ITEM, DRAFT) })

    const { screen } = await renderRoute('/items')

    await expect
      .element(screen.getByRole('grid', { name: 'Business items' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: 'widget-1' }))
      .toHaveAttribute('href', '/items/widget-1')
    const draft = screen.getByRole('row').filter({ hasText: 'sketch' })
    await expect
      .element(draft.getByText('Draft', { exact: true }))
      .toBeVisible()
    expect(draft.getByText('Not set').all()).toHaveLength(6)
    const complete = screen.getByRole('row').filter({ hasText: 'widget-1' })
    await expect.element(complete.getByText('Widget')).toBeVisible()
    expect(complete.getByText('Draft', { exact: true }).all()).toHaveLength(0)
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('2 business items shown.')
    expect(lastQuery(fetch)).toEqual({})
    await expectNoAccessibilityViolations(screen.container)
  })

  it('offers to add an item when there are none', async () => {
    stubApi({ [LIST]: () => businessItems() })

    const { screen } = await renderRoute('/items')

    await expect
      .element(screen.getByText('You have no business items yet.'))
      .toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: 'Add a business item' }))
      .toHaveAttribute('href', '/items/new')
    await expectNoAccessibilityViolations(screen.container)
  })

  it('says that no item matches the filters, and clears them', async () => {
    const fetch = stubApi({
      [LIST]: (request) =>
        new URL(request.url).searchParams.has('tier')
          ? businessItems()
          : businessItems(ITEM),
    })
    const { screen, router } = await renderRoute('/items?tier=A&sort=-name')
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
    await expect
      .element(screen.getByRole('radio', { name: 'Any' }))
      .toBeChecked()
    await expect
      .element(screen.getByRole('button', { name: 'Clear filters' }))
      .toHaveFocus()
  })

  it('doesn’t say that there are none while clearing filters that matched none', async () => {
    stubApi({
      [LIST]: (request) =>
        new URL(request.url).searchParams.has('tier')
          ? businessItems()
          : new Promise(() => undefined),
    })
    const { screen } = await renderRoute('/items?tier=A')
    await expect
      .element(screen.getByText('No business items match these filters.'))
      .toBeVisible()

    await screen.getByRole('button', { name: 'Clear filters' }).click()

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Loading your business items…')
    expect(
      screen.getByText('You have no business items yet.').all(),
    ).toHaveLength(0)
  })

  it('sorts by a column, then reverses it, keeping each in the URL', async () => {
    const fetch = stubApi({ [LIST]: () => businessItems(ITEM) })
    const { screen, router } = await renderRoute('/items?tier=B')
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
    const { screen } = await renderRoute('/items')

    for (const name of [
      'Canonical ID',
      'Name',
      'Start',
      'End',
      'Measure',
      'Rank',
      'Tier',
      'Draft',
    ]) {
      await expect
        .element(screen.getByRole('columnheader', { name }))
        .toHaveAttribute('aria-sort')
    }
  })

  it('filters by what’s chosen, once applied, keeping it in the URL', async () => {
    const fetch = stubApi({ [LIST]: () => businessItems(ITEM) })
    const { screen, router } = await renderRoute('/items')
    await expect
      .element(screen.getByRole('link', { name: 'widget-1' }))
      .toBeVisible()

    await screen
      .getByRole('radiogroup', { name: 'Tier' })
      .getByText('B', { exact: true })
      .click()
    await screen
      .getByRole('radiogroup', { name: 'Drafts' })
      .getByText('Leave out')
      .click()
    expect(requestsTo(fetch, LIST)).toHaveLength(1)
    await screen.getByRole('button', { name: 'Apply filters' }).click()

    await vi.waitFor(() => {
      expect(lastQuery(fetch)).toEqual({ tier: 'B', draft: 'false' })
    })
    expect(router.state.location.search).toEqual({ tier: 'B', draft: false })
    await expect
      .element(screen.getByRole('button', { name: 'Apply filters' }))
      .toHaveFocus()
  })

  it('keeps what’s chosen, and not yet applied, while sorting', async () => {
    stubApi({ [LIST]: () => businessItems(ITEM) })
    const { screen, router } = await renderRoute('/items')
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
    const { screen, router } = await renderRoute('/items?tier=A')
    await screen
      .getByRole('radiogroup', { name: 'Tier' })
      .getByText('B', { exact: true })
      .click()
    await screen.getByRole('button', { name: 'Apply filters' }).click()
    await vi.waitFor(() => {
      expect(router.state.location.search).toEqual({ tier: 'B' })
    })

    router.history.back()

    await expect
      .element(screen.getByRole('radio', { name: 'A', exact: true }))
      .toBeChecked()
  })

  it('shows the view that the URL keeps', async () => {
    const fetch = stubApi({ [LIST]: () => businessItems(ITEM) })

    const { screen } = await renderRoute(
      '/items?sort=-start&tier=C&draft=true&startFrom=2026-01-31&startTo=2026-02-28',
    )

    await expect
      .element(screen.getByRole('columnheader', { name: 'Start' }))
      .toHaveAttribute('aria-sort', 'descending')
    await expect
      .element(screen.getByRole('radio', { name: 'C', exact: true }))
      .toBeChecked()
    await expect
      .element(screen.getByRole('radio', { name: 'Only drafts' }))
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
      draft: 'true',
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
    const { screen } = await renderRoute('/items?sort=name')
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
    const { screen } = await renderRoute('/items')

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
    const { screen } = await renderRoute('/items')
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

    const { screen } = await renderRoute('/items')

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Loading your business items…')
    await expectNoAccessibilityViolations(screen.container)
  })
})
