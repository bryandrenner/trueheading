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

const DELETE = `DELETE /api/business-items/${ITEM.id}`
const RESTORE = `POST /api/business-items/${ITEM.id}/restore`
const DELETED_AT = '2026-11-18T09:15:00+00:00'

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

  it('shows an item in the trash as it is, with when it was deleted, and no way to edit it', async () => {
    const fetch = stubTrash(TRASHED)

    const { screen } = await renderRoute('/business-items/widget-1')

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
    expect(screen.getByRole('button', { name: 'Edit' }).all()).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Delete' }).all()).toHaveLength(0)
    await expect
      .element(screen.getByRole('link', { name: 'Trash' }))
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
    // In the list, then in the trash.
    const searched = requestsTo(fetch, 'GET /api/business-items').map(
      (request) => new URL(request.url).searchParams.get('trashed'),
    )
    expect(searched).toEqual([null, 'true'])
  })

  it('restores an item in the trash, naming its version, then shows it as it was', async () => {
    const fetch = stubTrash(TRASHED, {
      [RESTORE]: () => Response.json(RESTORED),
    })
    const { screen } = await renderRoute('/business-items/widget-1')

    await screen.getByRole('button', { name: 'Restore' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'Widget' }))
      .toHaveFocus()
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Restored from the trash.')
    await expect
      .element(screen.getByRole('button', { name: 'Edit' }))
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
    const [restored] = requestsTo(fetch, RESTORE)
    expect(restored?.headers.get('If-Match')).toBe('"4"')
  })

  it('says when an item in the trash was already restored elsewhere, and shows it', async () => {
    let answered = false
    stubApi({
      'GET /api/business-items': (request) => {
        const item = answered ? RESTORED : TRASHED
        const isTrash =
          new URL(request.url).searchParams.get('trashed') === 'true'
        return (item.deletedAt !== null) === isTrash
          ? businessItems(item)
          : businessItems()
      },
      [RESTORE]: () => {
        answered = true
        return problem(409, 'notInTrash')
      },
    })
    const { screen } = await renderRoute('/business-items/widget-1')

    await screen.getByRole('button', { name: 'Restore' }).click()

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent('This business item was already restored.')
    await expect
      .element(screen.getByRole('button', { name: 'Edit' }))
      .toBeVisible()
  })
})
