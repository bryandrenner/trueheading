import { expectNoAccessibilityViolations } from '@workspace/browser-testing/accessibility'
import { onlineManager } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import type { BusinessItem } from '../src/business-items/business-item.ts'
import { renderRoute } from './support/render-route.tsx'
import {
  ANTIFORGERY_TOKEN,
  businessItems,
  ITEM,
  problem,
  requestsTo,
  type Routes,
  stubApi,
} from './support/stub-api.ts'

const GET = `GET /api/business-items/${ITEM.id}`
const DELETE = `DELETE /api/business-items/${ITEM.id}`
const RESTORE = `POST /api/business-items/${ITEM.id}/restore`
const DELETED_AT = '2026-11-18T09:15:00+00:00'
const TRASHED_PAGE = `/business-items/~/trash/${ITEM.id}`
const DRAFT_PAGE = `/business-items/~/drafts/${ITEM.id}`

// Toasts show over every page, outside the app's own element.
const toasts = () => page.getByRole('alertdialog')

const TRASHED: BusinessItem = { ...ITEM, version: 4, deletedAt: DELETED_AT }
const RESTORED: BusinessItem = { ...ITEM, version: 5, deletedAt: null }

// As the page shows a time, in the browser's time zone and the `en` locale.
const shown = (time: string) =>
  new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(time))

// Stands in for the API, which has `item`, in the list or in the trash, as it is, and
// moves it as each of `routes` answers.
function stubTrash(item: BusinessItem, routes: Routes = {}) {
  let found = item
  const moving = (route: string): Routes => {
    const respond = routes[route]
    return respond === undefined
      ? {}
      : {
          [route]: async (request) => {
            const response = await respond(request)
            if (response.ok) {
              found = (await response.clone().json()) as BusinessItem
            }
            return response
          },
        }
  }
  return stubApi({
    [GET]: () => Response.json(found),
    'GET /api/business-items': (request) => {
      const isTrash =
        new URL(request.url).searchParams.get('trashed') === 'true'
      return (found.deletedAt !== null) === isTrash
        ? businessItems(found)
        : businessItems()
    },
    ...moving(DELETE),
    ...moving(RESTORE),
  })
}

describe('trashing a BusinessItem', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('deletes it, naming the version shown, then goes to the list, with a toast that undoes it', async () => {
    const fetch = stubTrash(ITEM, {
      [DELETE]: () => Response.json(TRASHED),
      [RESTORE]: () => Response.json(RESTORED),
    })
    const { screen, router } = await renderRoute('/business-items/widget-1')

    await screen.getByRole('button', { name: 'Delete' }).click()

    const toast = toasts()
    await expect
      .element(toast.getByText('Moved widget-1 to the trash.'))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/business-items')
    await expect
      .element(screen.getByRole('status').first())
      .toHaveTextContent('0 business items shown.')
    await expectNoAccessibilityViolations(screen.container)
    await expectNoAccessibilityViolations(toast.element())
    const [deleted] = requestsTo(fetch, DELETE)
    expect(deleted?.headers.get('If-Match')).toBe('"3"')
    expect(deleted?.headers.get('X-XSRF-TOKEN')).toBe(ANTIFORGERY_TOKEN)

    await toast.getByRole('button', { name: 'Undo' }).click()

    await expect.element(toasts().getByText('Restored widget-1.')).toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: 'widget-1' }))
      .toBeVisible()
    const [restored] = requestsTo(fetch, RESTORE)
    expect(restored?.headers.get('If-Match')).toBe('"4"')
    expect(restored?.headers.get('X-XSRF-TOKEN')).toBe(ANTIFORGERY_TOKEN)
  })

  it('deletes a draft from its page, then goes to the drafts', async () => {
    stubTrash(
      { ...ITEM, draft: true },
      { [DELETE]: () => Response.json({ ...TRASHED, draft: true }) },
    )
    const { screen, router } = await renderRoute(DRAFT_PAGE)

    await screen.getByRole('button', { name: 'Delete' }).click()

    await expect
      .element(toasts().getByText('Moved widget-1 to the trash.'))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/business-items/~/drafts')
  })

  it('no longer shows it at its canonical ID', async () => {
    stubTrash(ITEM, { [DELETE]: () => Response.json(TRASHED) })
    const { screen, router } = await renderRoute('/business-items/widget-1')
    await screen.getByRole('button', { name: 'Delete' }).click()
    await expect
      .poll(() => router.state.location.pathname)
      .toBe('/business-items')

    await router.navigate({
      to: '/business-items/$canonicalId',
      params: { canonicalId: 'widget-1' },
    })

    await expect
      .element(screen.getByRole('heading', { name: 'Business item not found' }))
      .toBeVisible()
  })

  it('says when undoing fails, and offers the trash', async () => {
    stubTrash(ITEM, {
      [DELETE]: () => Response.json(TRASHED),
      [RESTORE]: () => problem(412, 'preconditionFailed'),
    })
    const { screen, router } = await renderRoute('/business-items/widget-1')
    await screen.getByRole('button', { name: 'Delete' }).click()

    await toasts().getByRole('button', { name: 'Undo' }).click()

    const toast = toasts()
    await expect
      .element(
        toast.getByText(
          "We couldn't restore widget-1. You'll find it in the trash.",
        ),
      )
      .toBeVisible()
    await toast.getByRole('button', { name: 'Open the trash' }).click()
    await expect
      .poll(() => router.state.location.pathname)
      .toBe('/business-items/~/trash')
  })

  // Rather than waiting to send it until the browser is online again.
  it('fails at once while the browser is offline, and says so', async () => {
    stubTrash(ITEM, {
      [DELETE]: () => Promise.reject(new TypeError('Failed to fetch')),
    })
    const { screen } = await renderRoute('/business-items/widget-1')
    await expect
      .element(screen.getByRole('button', { name: 'Delete' }))
      .toBeVisible()

    onlineManager.setOnline(false)
    try {
      await screen.getByRole('button', { name: 'Delete' }).click()

      await expect
        .element(screen.getByRole('alert'))
        .toHaveTextContent(
          'You seem to be offline. Check your connection, and try again.',
        )
    } finally {
      onlineManager.setOnline(true)
    }
  })

  it('says that the item changed, rather than deleting a newer version, and shows it', async () => {
    const newer: BusinessItem = {
      ...ITEM,
      name: 'Changed elsewhere',
      version: 4,
    }
    let answered = false
    stubApi({
      'GET /api/business-items': (request) =>
        new URL(request.url).searchParams.has('trashed')
          ? businessItems()
          : businessItems(answered ? newer : ITEM),
      [DELETE]: () => {
        answered = true
        return problem(412, 'preconditionFailed')
      },
    })
    const { screen, router } = await renderRoute('/business-items/widget-1')

    await screen.getByRole('button', { name: 'Delete' }).click()

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'This business item changed after you loaded it, so nothing was done. Check it, then try again.',
      )
    await expect
      .element(screen.getByRole('heading', { name: 'Changed elsewhere' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/business-items/widget-1')
    expect(toasts().all()).toHaveLength(0)
    await expectNoAccessibilityViolations(screen.container)
  })

  it('goes to the item’s page in the trash, saying so, when someone else has moved it there', async () => {
    stubApi({
      'GET /api/business-items': () => businessItems(ITEM),
      [GET]: () => Response.json(TRASHED),
      [DELETE]: () => problem(409, 'inTrash'),
    })
    const { screen, router } = await renderRoute('/business-items/widget-1')

    await screen.getByRole('button', { name: 'Delete' }).click()

    await expect
      .element(
        toasts().getByText(
          'This business item was already moved to the trash.',
        ),
      )
      .toBeVisible()
    await expect.element(screen.getByText(/^In the trash since /)).toBeVisible()
    expect(router.state.location.pathname).toBe(TRASHED_PAGE)
  })
})

describe('a BusinessItem in the trash', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('is found by its ID, and shows as it is, with when it was deleted, and no way to edit it', async () => {
    const fetch = stubTrash(TRASHED)

    const { screen } = await renderRoute(TRASHED_PAGE)

    await expect
      .element(screen.getByRole('heading', { name: 'Widget' }))
      .toBeVisible()
    await expect
      .element(
        screen.getByText(
          `In the trash since ${shown(DELETED_AT)}. Restore it to edit it.`,
        ),
      )
      .toBeVisible()
    await expect
      .element(screen.getByRole('term').filter({ hasText: 'Rank' }))
      .toBeVisible()
    expect(screen.getByRole('button', { name: 'Edit' }).all()).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Delete' }).all()).toHaveLength(0)
    // The back link, above the subitems' own Trash link.
    await expect
      .element(screen.getByRole('link', { name: 'Trash' }).first())
      .toHaveAttribute('href', '/business-items/~/trash')
    await expectNoAccessibilityViolations(screen.container)
    expect(requestsTo(fetch, GET)).toHaveLength(1)
  })

  it('isn’t at its canonical ID, which offers the trash', async () => {
    const fetch = stubTrash(TRASHED)

    const { screen } = await renderRoute('/business-items/widget-1')

    await expect
      .element(screen.getByRole('heading', { name: 'Business item not found' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: 'trash', exact: true }))
      .toHaveAttribute('href', '/business-items/~/trash')
    await expectNoAccessibilityViolations(screen.container)
    // Only outside the trash.
    const searched = requestsTo(fetch, 'GET /api/business-items').map(
      (request) => new URL(request.url).searchParams.get('trashed'),
    )
    expect(searched).toEqual([null])
  })

  it('restores it, naming its version, then goes to its page, with a toast that says so', async () => {
    const fetch = stubTrash(TRASHED, {
      [RESTORE]: () => Response.json(RESTORED),
    })
    const { screen, router } = await renderRoute(TRASHED_PAGE)

    await screen.getByRole('button', { name: 'Restore' }).click()

    await expect.element(toasts().getByText('Restored widget-1.')).toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: 'Edit' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/business-items/widget-1')
    await expectNoAccessibilityViolations(screen.container)
    const [restored] = requestsTo(fetch, RESTORE)
    expect(restored?.headers.get('If-Match')).toBe('"4"')
    expect(restored?.headers.get('X-XSRF-TOKEN')).toBe(ANTIFORGERY_TOKEN)
  })

  it('restores a draft, then goes to its page among the drafts', async () => {
    stubTrash(
      { ...TRASHED, draft: true },
      { [RESTORE]: () => Response.json({ ...RESTORED, draft: true }) },
    )
    const { screen, router } = await renderRoute(TRASHED_PAGE)

    await screen.getByRole('button', { name: 'Restore' }).click()

    await expect.element(toasts().getByText('Restored widget-1.')).toBeVisible()
    // The back link, above the subitems' own Drafts link.
    await expect
      .element(screen.getByRole('link', { name: 'Drafts' }).first())
      .toHaveAttribute('href', '/business-items/~/drafts')
    expect(router.state.location.pathname).toBe(DRAFT_PAGE)
  })

  it('goes to its page, saying so, when someone else has already restored it', async () => {
    let answered = false
    stubApi({
      [GET]: () => Response.json(answered ? RESTORED : TRASHED),
      'GET /api/business-items': () => businessItems(RESTORED),
      [RESTORE]: () => {
        answered = true
        return problem(409, 'notInTrash')
      },
    })
    const { screen, router } = await renderRoute(TRASHED_PAGE)

    await screen.getByRole('button', { name: 'Restore' }).click()

    await expect
      .element(toasts().getByText('This business item was already restored.'))
      .toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: 'Edit' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/business-items/widget-1')
  })

  it('says that it changed, rather than restoring a newer version, and shows it', async () => {
    let answered = false
    stubApi({
      [GET]: () =>
        Response.json(
          answered
            ? { ...TRASHED, name: 'Changed elsewhere', version: 5 }
            : TRASHED,
        ),
      [RESTORE]: () => {
        answered = true
        return problem(412, 'preconditionFailed')
      },
    })
    const { screen, router } = await renderRoute(TRASHED_PAGE)

    await screen.getByRole('button', { name: 'Restore' }).click()

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'This business item changed after you loaded it, so nothing was done. Check it, then try again.',
      )
    await expect
      .element(screen.getByRole('heading', { name: 'Changed elsewhere' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe(TRASHED_PAGE)
    await expectNoAccessibilityViolations(screen.container)
  })

  it.each([
    {
      taken: ['canonicalId'],
      says: 'This business item’s canonical ID is taken, so it can’t be restored as it was.',
    },
    {
      taken: ['rank'],
      says: 'This business item’s rank is taken, so it can’t be restored as it was.',
    },
    {
      taken: ['canonicalId', 'rank'],
      says: 'This business item’s canonical ID and rank are taken, so it can’t be restored as it was.',
    },
  ])(
    'says when another item has its $taken, which refuses restoring it, stays in the trash, and offers to restore it as a draft',
    async ({ taken, says }) => {
      stubTrash(TRASHED, {
        [RESTORE]: () =>
          problem(409, 'restoreConflict', {
            errors: Object.fromEntries(
              taken.map((field) => [field, ['Another item has it.']]),
            ),
            errorCodes: Object.fromEntries(
              taken.map((field) => [field, ['taken']]),
            ),
          }),
      })
      const { screen, router } = await renderRoute(TRASHED_PAGE)

      await screen.getByRole('button', { name: 'Restore' }).click()

      await expect.element(screen.getByRole('alert')).toHaveTextContent(says)
      await expect
        .element(screen.getByRole('button', { name: 'Restore as a draft' }))
        .toBeVisible()
      expect(router.state.location.pathname).toBe(TRASHED_PAGE)
      await expectNoAccessibilityViolations(screen.container)
    },
  )

  it('restores it as a draft, when another item has its values, then goes to its page among the drafts', async () => {
    const fetch = stubTrash(TRASHED, {
      [RESTORE]: (request) =>
        new URL(request.url).searchParams.get('asDraft') === 'true'
          ? Response.json({ ...RESTORED, draft: true })
          : problem(409, 'restoreConflict', {
              errors: { rank: ['Another item has it.'] },
              errorCodes: { rank: ['taken'] },
            }),
    })
    const { screen, router } = await renderRoute(TRASHED_PAGE)
    await screen.getByRole('button', { name: 'Restore' }).click()

    await screen.getByRole('button', { name: 'Restore as a draft' }).click()

    await expect
      .element(toasts().getByText('Restored widget-1 as a draft.'))
      .toBeVisible()
    await expect.poll(() => router.state.location.pathname).toBe(DRAFT_PAGE)
    await expect
      .element(screen.getByText('Draft', { exact: true }))
      .toBeVisible()
    const [asItWas, asDraft] = requestsTo(fetch, RESTORE).map(
      (request) => new URL(request.url).search,
    )
    expect([asItWas, asDraft]).toEqual(['', '?asDraft=true'])
  })

  it('goes to its page at its canonical ID, once it isn’t in the trash', async () => {
    stubTrash(ITEM)

    const { screen, router } = await renderRoute(TRASHED_PAGE)

    await expect
      .element(screen.getByRole('button', { name: 'Edit' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/business-items/widget-1')
  })

  it('says so when no item has the ID', async () => {
    stubApi({ [GET]: () => problem(404, 'notFound') })

    const { screen } = await renderRoute(TRASHED_PAGE)

    await expect
      .element(screen.getByRole('heading', { name: 'Business item not found' }))
      .toBeVisible()
    await expect
      .element(screen.getByText('No business item of yours has this ID.'))
      .toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: 'Trash' }))
      .toHaveAttribute('href', '/business-items/~/trash')
    await expectNoAccessibilityViolations(screen.container)
  })

  it('is at the trash’s link to it', async () => {
    stubTrash(TRASHED)
    const { screen, router } = await renderRoute('/business-items/~/trash')

    await screen.getByRole('link', { name: 'widget-1' }).click()

    await expect.element(screen.getByText(/^In the trash since /)).toBeVisible()
    expect(router.state.location.pathname).toBe(TRASHED_PAGE)
  })
})
