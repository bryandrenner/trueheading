import { expectNoAccessibilityViolations } from '@workspace/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BusinessItem } from '../src/business-items/business-item.ts'
import { renderRoute } from './support/render-route.tsx'
import {
  ANTIFORGERY_TOKEN,
  businessItemPage,
  businessItems,
  ITEM,
  problem,
  requestsTo,
  stubApi,
} from './support/stub-api.ts'

const LIST = 'GET /api/business-items'
const RESTORE = `POST /api/business-items/${ITEM.id}/restore`

const TRASHED: BusinessItem = {
  ...ITEM,
  version: 4,
  deletedAt: '2026-11-18T09:15:00+00:00',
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
  deletedAt: '2026-11-17T08:00:00+00:00',
}

// As the page shows a time, in the browser's time zone and the `en` locale.
const shown = (time: string) =>
  new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(time))

describe('the trash', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('lists the trashed items, with the latest deleted first, and when each was deleted', async () => {
    const fetch = stubApi({ [LIST]: () => businessItems(TRASHED, DRAFT) })

    const { screen } = await renderRoute('/business-items/~/trash')

    await expect
      .element(screen.getByRole('heading', { name: 'Trash' }))
      .toBeVisible()
    const rows = screen.getByRole('grid', { name: 'Trash' }).getByRole('row')
    // In the order that the API answers, which is the latest deleted first.
    const latest = rows.nth(1)
    await expect
      .element(latest.getByRole('link', { name: 'widget-1' }))
      .toHaveAttribute('href', `/business-items/~/trash/${TRASHED.id}`)
    await expect
      .element(latest.getByText('Widget', { exact: true }))
      .toBeVisible()
    await expect
      .element(latest.getByText(shown(TRASHED.deletedAt ?? '')))
      .toBeVisible()
    // A draft without a name.
    const earlier = rows.nth(2)
    await expect
      .element(earlier.getByRole('link', { name: 'sketch' }))
      .toBeVisible()
    await expect.element(earlier.getByText('Not set')).toBeVisible()
    await expect
      .element(earlier.getByText(shown(DRAFT.deletedAt ?? '')))
      .toBeVisible()
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('2 business items shown.')
    await expectNoAccessibilityViolations(screen.container)
    const [listed] = requestsTo(fetch, LIST)
    const query = new URL(listed?.url ?? '').searchParams
    expect(query.get('trashed')).toBe('true')
    expect(query.get('sort')).toBe('-deletedAt')
  })

  it('names a draft without a canonical ID as untitled', async () => {
    stubApi({ [LIST]: () => businessItems({ ...DRAFT, canonicalId: null }) })

    const { screen } = await renderRoute('/business-items/~/trash')

    await expect
      .element(screen.getByRole('link', { name: 'Untitled draft' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: 'Restore Untitled draft' }))
      .toBeVisible()
  })

  it('says when the trash is empty', async () => {
    stubApi({ [LIST]: () => businessItems() })

    const { screen } = await renderRoute('/business-items/~/trash')

    await expect.element(screen.getByText('The trash is empty.')).toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
  })

  it('loads more, from the cursor that the page before ended with', async () => {
    const fetch = stubApi({
      [LIST]: (request) =>
        new URL(request.url).searchParams.get('cursor') === 'next'
          ? businessItems(DRAFT)
          : businessItemPage([TRASHED], 'next'),
    })
    const { screen } = await renderRoute('/business-items/~/trash')

    await screen.getByRole('button', { name: 'Load more' }).click()

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('2 business items shown.')
    await expect.element(screen.getByRole('status')).toHaveFocus()
    expect(requestsTo(fetch, LIST)).toHaveLength(2)
  })

  it('restores an item, naming its version, which then leaves the trash', async () => {
    let restored = false
    const fetch = stubApi({
      [LIST]: () =>
        restored ? businessItems(DRAFT) : businessItems(TRASHED, DRAFT),
      [RESTORE]: () => {
        restored = true
        return Response.json({ ...TRASHED, version: 5, deletedAt: null })
      },
    })
    const { screen, router } = await renderRoute('/business-items/~/trash')

    await screen.getByRole('button', { name: 'Restore widget-1' }).click()

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Restored widget-1. 1 business item shown.')
    await expect.element(screen.getByRole('status')).toHaveFocus()
    // Its row would open it, but the button is pressed alone.
    expect(router.state.location.pathname).toBe('/business-items/~/trash')
    expect(screen.getByRole('link', { name: 'widget-1' }).all()).toHaveLength(0)
    await expectNoAccessibilityViolations(screen.container)
    const [request] = requestsTo(fetch, RESTORE)
    expect(request?.headers.get('If-Match')).toBe('"4"')
    expect(request?.headers.get('X-XSRF-TOKEN')).toBe(ANTIFORGERY_TOKEN)
  })

  it('says when an item changed after the trash was loaded, and loads it again', async () => {
    const fetch = stubApi({
      [LIST]: () => businessItems(TRASHED),
      [RESTORE]: () => problem(412, 'preconditionFailed'),
    })
    const { screen } = await renderRoute('/business-items/~/trash')

    await screen.getByRole('button', { name: 'Restore widget-1' }).click()

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'widget-1 changed after the trash was loaded, so it wasn’t restored. Check it, then try again.',
      )
    await expect
      .poll(() => requestsTo(fetch, LIST).length)
      .toBeGreaterThanOrEqual(2)
  })

  it('says which of an item’s values another has, when that refuses restoring it, and keeps it', async () => {
    stubApi({
      [LIST]: () => businessItems(TRASHED),
      [RESTORE]: () =>
        problem(409, 'restoreConflict', {
          errors: {
            canonicalId: ['Another item in your team has this canonical ID.'],
            rank: ['Another item in your team has this rank.'],
          },
          errorCodes: { canonicalId: ['taken'], rank: ['taken'] },
        }),
    })
    const { screen } = await renderRoute('/business-items/~/trash')

    await screen.getByRole('button', { name: 'Restore widget-1' }).click()

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'This business item’s canonical ID and rank are taken, so it can’t be restored as it was.',
      )
    await expect
      .element(screen.getByRole('link', { name: 'widget-1' }))
      .toBeVisible()
    await expect
      .element(
        screen.getByRole('button', { name: 'Restore widget-1 as a draft' }),
      )
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
  })

  it('restores an item as a draft, when another item has its values, which then leaves the trash', async () => {
    let restored = false
    const fetch = stubApi({
      [LIST]: () =>
        restored ? businessItems(DRAFT) : businessItems(TRASHED, DRAFT),
      [RESTORE]: (request) => {
        if (new URL(request.url).searchParams.get('asDraft') !== 'true') {
          return problem(409, 'restoreConflict', {
            errors: { rank: ['Another item in your team has this rank.'] },
            errorCodes: { rank: ['taken'] },
          })
        }
        restored = true
        return Response.json({
          ...TRASHED,
          draft: true,
          version: 5,
          deletedAt: null,
        })
      },
    })
    const { screen } = await renderRoute('/business-items/~/trash')
    await screen.getByRole('button', { name: 'Restore widget-1' }).click()

    await screen
      .getByRole('button', { name: 'Restore widget-1 as a draft' })
      .click()

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Restored widget-1 as a draft. 1 business item shown.')
    await expect.element(screen.getByRole('status')).toHaveFocus()
    expect(screen.getByRole('alert').all()).toHaveLength(0)
    expect(screen.getByRole('link', { name: 'widget-1' }).all()).toHaveLength(0)
    await expectNoAccessibilityViolations(screen.container)
    const [, asDraft] = requestsTo(fetch, RESTORE)
    expect(new URL(asDraft?.url ?? '').search).toBe('?asDraft=true')
    expect(asDraft?.headers.get('If-Match')).toBe('"4"')
  })
})
