import { expectNoAccessibilityViolations } from '@workspace/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BusinessItem } from '../src/business-items/business-item.ts'
import { renderRoute } from './support/render-route.tsx'
import {
  badGateway,
  businessItemPage,
  businessItems,
  ITEM,
  problem,
  requestsTo,
  stubApi,
} from './support/stub-api.ts'

const LIST = 'GET /api/business-items'
const GET = `GET /api/business-items/${ITEM.id}`
const DRAFT_PAGE = `/business-items/~/drafts/${ITEM.id}`

const DRAFT: BusinessItem = {
  ...ITEM,
  draft: true,
  name: 'Sketch',
  start: null,
  end: null,
  measure: null,
  rank: null,
  tier: null,
  notes: null,
}

const SECOND_DRAFT: BusinessItem = {
  ...DRAFT,
  id: '0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e31',
  canonicalId: 'widget-2',
  name: null,
}

// As the page shows a time, in the browser's time zone and the `en` locale.
const shown = (time: string) =>
  new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(time))

// What the page asked the API for last.
function lastQuery(fetch: ReturnType<typeof stubApi>) {
  const request = requestsTo(fetch, LIST).at(-1)
  return Object.fromEntries(new URL(request?.url ?? '').searchParams)
}

describe('the drafts', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('lists each, with the latest changed first, linked to its page by its ID', async () => {
    const fetch = stubApi({ [LIST]: () => businessItems(DRAFT, SECOND_DRAFT) })

    const { screen } = await renderRoute('/business-items/~/drafts')

    await expect
      .element(screen.getByRole('grid', { name: 'Drafts' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: 'widget-1' }))
      .toHaveAttribute('href', DRAFT_PAGE)
    const row = screen.getByRole('row').filter({ hasText: 'widget-1' })
    await expect.element(row.getByText('Sketch')).toBeVisible()
    await expect.element(row.getByText(shown(DRAFT.updatedAt))).toBeVisible()
    await expect
      .element(
        screen
          .getByRole('row')
          .filter({ hasText: 'widget-2' })
          .getByText('Not set'),
      )
      .toBeVisible()
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('2 business items shown.')
    expect(lastQuery(fetch)).toEqual({ draft: 'true', sort: '-updatedAt' })
    await expect
      .element(screen.getByRole('link', { name: 'Business items' }))
      .toHaveAttribute('href', '/business-items')
    await expectNoAccessibilityViolations(screen.container)
  })

  it('names a draft without a canonical ID as untitled, and links it by its ID', async () => {
    stubApi({ [LIST]: () => businessItems({ ...DRAFT, canonicalId: null }) })

    const { screen } = await renderRoute('/business-items/~/drafts')

    await expect
      .element(screen.getByRole('link', { name: 'Untitled draft' }))
      .toHaveAttribute('href', DRAFT_PAGE)
  })

  it('says when there are none', async () => {
    stubApi({ [LIST]: () => businessItems() })

    const { screen } = await renderRoute('/business-items/~/drafts')

    await expect.element(screen.getByText('You have no drafts.')).toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
  })

  it('loads more from where the page ended', async () => {
    const fetch = stubApi({
      [LIST]: (request) =>
        new URL(request.url).searchParams.has('cursor')
          ? businessItems(SECOND_DRAFT)
          : businessItemPage([DRAFT], 'the-cursor'),
    })
    const { screen } = await renderRoute('/business-items/~/drafts')

    await screen.getByRole('button', { name: 'Load more' }).click()

    await expect
      .element(screen.getByRole('link', { name: 'widget-2' }))
      .toBeVisible()
    expect(lastQuery(fetch)).toEqual({
      draft: 'true',
      sort: '-updatedAt',
      cursor: 'the-cursor',
    })
    await expect.element(screen.getByRole('status')).toHaveFocus()
  })

  it('alerts the user, and tries again when asked, when the API fails', async () => {
    let respond = badGateway
    stubApi({ [LIST]: () => respond() })
    const { screen } = await renderRoute('/business-items/~/drafts')
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        "We couldn't load your drafts. Please try again in a moment.",
      )

    respond = () => businessItems(DRAFT)
    await screen.getByRole('button', { name: 'Try again' }).click()

    await expect
      .element(screen.getByRole('link', { name: 'widget-1' }))
      .toBeVisible()
  })
})

describe('a draft’s page', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('leads back to the drafts', async () => {
    stubApi({ [GET]: () => Response.json(DRAFT) })

    const { screen } = await renderRoute(DRAFT_PAGE)

    await expect
      .element(screen.getByRole('heading', { name: 'Sketch' }))
      .toBeVisible()
    // Above the heading, before the subitems' own Drafts link.
    await expect
      .element(screen.getByRole('link', { name: 'Drafts' }).first())
      .toHaveAttribute('href', '/business-items/~/drafts')
  })

  it('goes to a finished item’s page, at its canonical ID', async () => {
    stubApi({
      [GET]: () => Response.json(ITEM),
      [LIST]: () => businessItems(ITEM),
    })

    const { screen, router } = await renderRoute(DRAFT_PAGE)

    await expect
      .element(screen.getByRole('heading', { name: 'Widget' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/business-items/widget-1')
  })

  it('goes to a trashed draft’s page, in the trash', async () => {
    const trashed = { ...DRAFT, deletedAt: '2026-11-18T09:15:00+00:00' }
    stubApi({ [GET]: () => Response.json(trashed) })

    const { screen, router } = await renderRoute(DRAFT_PAGE)

    await expect
      .element(screen.getByRole('button', { name: 'Restore' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe(
      `/business-items/~/trash/${ITEM.id}`,
    )
  })

  it('says so when no item has the ID', async () => {
    stubApi({ [GET]: () => problem(404, 'notFound') })

    const { screen } = await renderRoute(DRAFT_PAGE)

    await expect
      .element(screen.getByRole('heading', { name: 'Business item not found' }))
      .toBeVisible()
    await expect
      .element(screen.getByText('No business item of yours has this ID.'))
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
  })
})
