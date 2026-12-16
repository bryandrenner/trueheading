import { expectNoAccessibilityViolations } from '@workspace/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import type { BusinessItem } from '../src/business-items/business-item.ts'
import type { Subitem } from '../src/subitems/subitem.ts'
import { renderRoute } from './support/render-route.tsx'
import {
  ANTIFORGERY_TOKEN,
  businessItems,
  ITEM,
  problem,
  requestsTo,
  type Routes,
  stubApi,
  SUBITEM,
  subitems,
} from './support/stub-api.ts'

const LIST_ITEMS = 'GET /api/business-items'
const GET_ITEM = `GET /api/business-items/${ITEM.id}`
const LIST_SUBITEMS = `GET /api/business-items/${ITEM.id}/subitems`
const SUBITEM_PATH = `/api/business-items/${ITEM.id}/subitems/${SUBITEM.id}`
const GET_SUBITEM = `GET ${SUBITEM_PATH}`
const PUT_SUBITEM = `PUT ${SUBITEM_PATH}`
const DELETE_SUBITEM = `DELETE ${SUBITEM_PATH}`
const RESTORE_SUBITEM = `POST ${SUBITEM_PATH}/restore`

const ITEM_PAGE = '/business-items/widget-1'
const SUBITEM_PAGE = `${ITEM_PAGE}/subitems/march-delivery`
const DRAFT_PAGE = `${ITEM_PAGE}/subitems/~/drafts/${SUBITEM.id}`
const TRASH_PAGE = `${ITEM_PAGE}/subitems/~/trash`
const TRASHED_PAGE = `${TRASH_PAGE}/${SUBITEM.id}`
const DELETED_AT = '2026-12-15T15:30:00+00:00'

const TRASHED: Subitem = { ...SUBITEM, version: 2, deletedAt: DELETED_AT }
const RESTORED: Subitem = { ...SUBITEM, version: 3 }
const TRASHED_ITEM: BusinessItem = {
  ...ITEM,
  deletedAt: '2026-12-15T09:00:00+00:00',
}
const TRASHED_ITEM_PAGE = `/business-items/~/trash/${ITEM.id}`

// What a subitem's page says while its business item is in the trash.
const BUSINESS_ITEM_IN_TRASH_NOTE =
  'Its business item is in the trash, so it can’t be changed. Restore the business item first.'

// Toasts show over every page, outside the app's own element.
const toasts = () => page.getByRole('alertdialog')

// As the page shows a time, in the browser's time zone and the `en` locale.
const shown = (time: string) =>
  new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(time))

/**
 * Stands in for the API, with `item` at its canonical ID and its ID, and `subitem` by its
 * ID, and among the finished subitems, the drafts, or the trash, as it is, which moves as
 * each of `routes` answers.
 */
function stubSubitemTrash(
  subitem: Subitem,
  routes: Routes = {},
  item: BusinessItem = ITEM,
) {
  let found = subitem
  const moving = (route: string): Routes => {
    const respond = routes[route]
    return respond === undefined
      ? {}
      : {
          [route]: async (request) => {
            const response = await respond(request)
            if (response.ok) {
              found = (await response.clone().json()) as Subitem
            }
            return response
          },
        }
  }
  return stubApi({
    [LIST_ITEMS]: () => businessItems(item),
    [GET_ITEM]: () => Response.json(item),
    [LIST_SUBITEMS]: (request) => {
      const query = new URL(request.url).searchParams
      const isListed =
        query.get('trashed') === 'true'
          ? found.deletedAt !== null
          : found.deletedAt === null &&
            found.draft === (query.get('draft') === 'true')
      return subitems(...(isListed ? [found] : []))
    },
    [GET_SUBITEM]: () => Response.json(found),
    ...routes,
    ...moving(DELETE_SUBITEM),
    ...moving(RESTORE_SUBITEM),
  })
}

describe('trashing a subitem', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('deletes it, naming the version shown, then goes to its business item’s page, with a toast that undoes it', async () => {
    const fetch = stubSubitemTrash(SUBITEM, {
      [DELETE_SUBITEM]: () => Response.json(TRASHED),
      [RESTORE_SUBITEM]: () => Response.json(RESTORED),
    })
    const { screen, router } = await renderRoute(SUBITEM_PAGE)

    await screen.getByRole('button', { name: 'Delete' }).click()

    const toast = toasts()
    await expect
      .element(toast.getByText('Moved march-delivery to the trash.'))
      .toBeVisible()
    expect(router.state.location.pathname).toBe(ITEM_PAGE)
    await expect
      .element(screen.getByText('This business item has no subitems.'))
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
    await expectNoAccessibilityViolations(toast.element())
    const [deleted] = requestsTo(fetch, DELETE_SUBITEM)
    expect(deleted?.headers.get('If-Match')).toBe('"1"')
    expect(deleted?.headers.get('X-XSRF-TOKEN')).toBe(ANTIFORGERY_TOKEN)

    await toast.getByRole('button', { name: 'Undo' }).click()

    await expect
      .element(toasts().getByText('Restored march-delivery.'))
      .toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: 'march-delivery' }))
      .toBeVisible()
    const [restored] = requestsTo(fetch, RESTORE_SUBITEM)
    expect(restored?.headers.get('If-Match')).toBe('"2"')
    expect(restored?.headers.get('X-XSRF-TOKEN')).toBe(ANTIFORGERY_TOKEN)
  })

  it('deletes a draft from its page, then goes to its business item’s page', async () => {
    const draft: Subitem = { ...SUBITEM, draft: true }
    stubSubitemTrash(draft, {
      [DELETE_SUBITEM]: () => Response.json({ ...TRASHED, draft: true }),
    })
    const { screen, router } = await renderRoute(DRAFT_PAGE)

    await screen.getByRole('button', { name: 'Delete' }).click()

    await expect
      .element(toasts().getByText('Moved march-delivery to the trash.'))
      .toBeVisible()
    expect(router.state.location.pathname).toBe(ITEM_PAGE)
  })

  it('no longer shows it at its canonical ID', async () => {
    stubSubitemTrash(SUBITEM, {
      [DELETE_SUBITEM]: () => Response.json(TRASHED),
    })
    const { screen, router } = await renderRoute(SUBITEM_PAGE)
    await screen.getByRole('button', { name: 'Delete' }).click()
    await expect.poll(() => router.state.location.pathname).toBe(ITEM_PAGE)

    await router.navigate({
      to: '/business-items/$canonicalId/subitems/$subitemCanonicalId',
      params: { canonicalId: 'widget-1', subitemCanonicalId: 'march-delivery' },
    })

    await expect
      .element(screen.getByRole('heading', { name: 'Subitem not found' }))
      .toBeVisible()
  })

  it('says when undoing fails, and offers the subitem trash', async () => {
    stubSubitemTrash(SUBITEM, {
      [DELETE_SUBITEM]: () => Response.json(TRASHED),
      [RESTORE_SUBITEM]: () => problem(412, 'preconditionFailed'),
    })
    const { screen, router } = await renderRoute(SUBITEM_PAGE)
    await screen.getByRole('button', { name: 'Delete' }).click()

    await toasts().getByRole('button', { name: 'Undo' }).click()

    const toast = toasts()
    await expect
      .element(
        toast.getByText(
          "We couldn't restore march-delivery. You'll find it in the subitem trash.",
        ),
      )
      .toBeVisible()
    await toast.getByRole('button', { name: 'Open the subitem trash' }).click()
    await expect.poll(() => router.state.location.pathname).toBe(TRASH_PAGE)
  })

  it('says that the subitem changed, rather than deleting a newer version, and shows it', async () => {
    const newer: Subitem = { ...SUBITEM, name: 'Changed elsewhere', version: 2 }
    let answered = false
    stubApi({
      [LIST_ITEMS]: () => businessItems(ITEM),
      [LIST_SUBITEMS]: () => subitems(answered ? newer : SUBITEM),
      [DELETE_SUBITEM]: () => {
        answered = true
        return problem(412, 'preconditionFailed')
      },
    })
    const { screen, router } = await renderRoute(SUBITEM_PAGE)

    await screen.getByRole('button', { name: 'Delete' }).click()

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'This subitem changed after you loaded it, so nothing was done. Check it, then try again.',
      )
    await expect
      .element(screen.getByRole('heading', { name: 'Changed elsewhere' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe(SUBITEM_PAGE)
    expect(toasts().all()).toHaveLength(0)
    await expectNoAccessibilityViolations(screen.container)
  })

  it('goes to the subitem’s page in the trash, saying so, when someone else has moved it there', async () => {
    stubApi({
      [LIST_ITEMS]: () => businessItems(ITEM),
      [LIST_SUBITEMS]: () => subitems(SUBITEM),
      [GET_SUBITEM]: () => Response.json(TRASHED),
      [DELETE_SUBITEM]: () => problem(409, 'inTrash'),
    })
    const { screen, router } = await renderRoute(SUBITEM_PAGE)

    await screen.getByRole('button', { name: 'Delete' }).click()

    await expect
      .element(
        toasts().getByText('This subitem was already moved to the trash.'),
      )
      .toBeVisible()
    await expect.element(screen.getByText(/^In the trash since /)).toBeVisible()
    expect(router.state.location.pathname).toBe(TRASHED_PAGE)
  })

  it('says so when saving an edit to a subitem that someone else has moved to the trash', async () => {
    stubSubitemTrash(SUBITEM, {
      [PUT_SUBITEM]: () => problem(409, 'inTrash'),
    })
    const { screen } = await renderRoute(SUBITEM_PAGE)
    await screen.getByRole('button', { name: 'Edit' }).click()

    await screen.getByRole('textbox', { name: 'Name' }).fill('Late delivery')
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'This subitem is in the trash, so it can’t be changed. Restore it first.',
      )
  })

  it('isn’t offered while its business item is in the trash', async () => {
    stubSubitemTrash(SUBITEM, {}, TRASHED_ITEM)

    const { screen } = await renderRoute(
      `${TRASHED_ITEM_PAGE}/subitems/march-delivery`,
    )

    await expect
      .element(screen.getByRole('heading', { name: 'March delivery' }))
      .toBeVisible()
    await expect
      .element(screen.getByText(BUSINESS_ITEM_IN_TRASH_NOTE))
      .toBeVisible()
    expect(screen.getByRole('button', { name: 'Delete' }).all()).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Edit' }).all()).toHaveLength(0)
  })
})

describe('a business item’s subitem trash', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('is linked from the business item’s page', async () => {
    stubSubitemTrash(SUBITEM)
    const { screen, router } = await renderRoute(ITEM_PAGE)

    await screen.getByRole('link', { name: 'Subitem trash' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'Subitem trash', level: 1 }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe(TRASH_PAGE)
  })

  it('is linked as Trash, named apart from a trashed business item’s own Trash link', async () => {
    stubSubitemTrash(SUBITEM, {}, TRASHED_ITEM)
    const { screen } = await renderRoute(TRASHED_ITEM_PAGE)

    await expect
      .element(screen.getByRole('link', { name: 'Subitem trash' }))
      .toHaveTextContent('Trash')
    // The back link to the business items' trash, alone.
    await expect
      .element(screen.getByRole('link', { name: 'Trash' }))
      .toHaveAttribute('href', '/business-items/~/trash')
  })

  it('lists the trashed subitems, with the latest deleted first, and when each was deleted, linked to its page', async () => {
    const fetch = stubSubitemTrash(TRASHED)
    const { screen, router } = await renderRoute(TRASH_PAGE)

    const table = screen.getByRole('grid', { name: 'Subitem trash' })
    await expect
      .element(table.getByRole('row').nth(1))
      .toHaveTextContent(
        `march-deliveryMarch deliveryMarch 2027${shown(DELETED_AT)}`,
      )
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('1 subitem shown.')
    await expect
      .element(screen.getByRole('link', { name: 'Widget' }))
      .toHaveAttribute('href', ITEM_PAGE)
    await expectNoAccessibilityViolations(screen.container)
    const [listed] = requestsTo(fetch, LIST_SUBITEMS).filter((request) =>
      new URL(request.url).searchParams.has('trashed'),
    )
    expect(Object.fromEntries(new URL(listed?.url ?? '').searchParams)).toEqual(
      { trashed: 'true', sort: '-deletedAt' },
    )

    await screen.getByRole('link', { name: 'march-delivery' }).click()

    await expect.element(screen.getByText(/^In the trash since /)).toBeVisible()
    expect(router.state.location.pathname).toBe(TRASHED_PAGE)
  })

  it('says when it’s empty', async () => {
    stubSubitemTrash(SUBITEM)

    const { screen } = await renderRoute(TRASH_PAGE)

    await expect
      .element(screen.getByText('This business item’s subitem trash is empty.'))
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
  })

  it('is under each of the business item’s addresses', async () => {
    stubSubitemTrash(TRASHED, {}, TRASHED_ITEM)
    const { screen, router } = await renderRoute(
      `${TRASHED_ITEM_PAGE}/subitems/~/trash`,
    )
    // Since nothing is restored there until the business item is.
    await expect
      .element(
        screen.getByText(
          'Subitems that you delete wait here. Restore the business item, then open one to restore it.',
        ),
      )
      .toBeVisible()

    await screen.getByRole('link', { name: 'march-delivery' }).click()

    await expect.element(screen.getByText(/^In the trash since /)).toBeVisible()
    expect(router.state.location.pathname).toBe(
      `${TRASHED_ITEM_PAGE}/subitems/~/trash/${SUBITEM.id}`,
    )
  })
})

describe('a subitem in the trash', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('is found by its ID, and shows as it is, with when it was deleted, and no way to edit it', async () => {
    stubSubitemTrash(TRASHED)

    const { screen } = await renderRoute(TRASHED_PAGE)

    await expect
      .element(screen.getByRole('heading', { name: 'March delivery' }))
      .toBeVisible()
    await expect
      .element(
        screen.getByText(
          `In the trash since ${shown(DELETED_AT)}. Restore it to edit it.`,
        ),
      )
      .toBeVisible()
    await expect
      .element(screen.getByRole('term').filter({ hasText: 'Month' }))
      .toBeVisible()
    expect(screen.getByRole('button', { name: 'Edit' }).all()).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Delete' }).all()).toHaveLength(0)
    await expect
      .element(screen.getByRole('link', { name: 'Subitem trash' }))
      .toHaveAttribute('href', TRASH_PAGE)
    await expectNoAccessibilityViolations(screen.container)
  })

  it('restores it, naming its version, then goes to its page, with a toast that says so', async () => {
    const fetch = stubSubitemTrash(TRASHED, {
      [RESTORE_SUBITEM]: () => Response.json(RESTORED),
    })
    const { screen, router } = await renderRoute(TRASHED_PAGE)

    await screen.getByRole('button', { name: 'Restore' }).click()

    await expect
      .element(toasts().getByText('Restored march-delivery.'))
      .toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: 'Edit' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe(SUBITEM_PAGE)
    await expectNoAccessibilityViolations(screen.container)
    const [restored] = requestsTo(fetch, RESTORE_SUBITEM)
    expect(restored?.headers.get('If-Match')).toBe('"2"')
    expect(restored?.headers.get('X-XSRF-TOKEN')).toBe(ANTIFORGERY_TOKEN)
  })

  it('goes to its page, saying so, when someone else has already restored it', async () => {
    let answered = false
    stubApi({
      [LIST_ITEMS]: () => businessItems(ITEM),
      [GET_SUBITEM]: () => Response.json(answered ? RESTORED : TRASHED),
      [LIST_SUBITEMS]: () => subitems(RESTORED),
      [RESTORE_SUBITEM]: () => {
        answered = true
        return problem(409, 'notInTrash')
      },
    })
    const { screen, router } = await renderRoute(TRASHED_PAGE)

    await screen.getByRole('button', { name: 'Restore' }).click()

    await expect
      .element(toasts().getByText('This subitem was already restored.'))
      .toBeVisible()
    await expect
      .element(screen.getByRole('button', { name: 'Edit' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe(SUBITEM_PAGE)
  })

  it('says that it changed, rather than restoring a newer version, and shows it', async () => {
    let answered = false
    stubApi({
      [LIST_ITEMS]: () => businessItems(ITEM),
      [GET_SUBITEM]: () =>
        Response.json(
          answered
            ? { ...TRASHED, name: 'Changed elsewhere', version: 3 }
            : TRASHED,
        ),
      [RESTORE_SUBITEM]: () => {
        answered = true
        return problem(412, 'preconditionFailed')
      },
    })
    const { screen, router } = await renderRoute(TRASHED_PAGE)

    await screen.getByRole('button', { name: 'Restore' }).click()

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'This subitem changed after you loaded it, so nothing was done. Check it, then try again.',
      )
    await expect
      .element(screen.getByRole('heading', { name: 'Changed elsewhere' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe(TRASHED_PAGE)
  })

  it.each([
    {
      taken: ['canonicalId'],
      says: 'Another subitem of this business item has this one’s canonical ID, so it can’t be restored as it was.',
    },
    {
      taken: ['month'],
      says: 'Another subitem of this business item has this one’s month, so it can’t be restored as it was.',
    },
    {
      taken: ['canonicalId', 'month'],
      says: 'Another subitem of this business item has this one’s canonical ID and month, so it can’t be restored as it was.',
    },
  ])(
    'says when another subitem has its $taken, which refuses restoring it, stays in the trash, and offers to restore it as a draft',
    async ({ taken, says }) => {
      stubSubitemTrash(TRASHED, {
        [RESTORE_SUBITEM]: () =>
          problem(409, 'restoreConflict', {
            errors: Object.fromEntries(
              taken.map((field) => [field, ['Another subitem has it.']]),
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

  it('restores it as a draft, when another subitem has its values, then goes to its page among the drafts', async () => {
    const fetch = stubSubitemTrash(TRASHED, {
      [RESTORE_SUBITEM]: (request) =>
        new URL(request.url).searchParams.get('asDraft') === 'true'
          ? Response.json({ ...RESTORED, draft: true })
          : problem(409, 'restoreConflict', {
              errors: { month: ['Another subitem has it.'] },
              errorCodes: { month: ['taken'] },
            }),
    })
    const { screen, router } = await renderRoute(TRASHED_PAGE)
    await screen.getByRole('button', { name: 'Restore' }).click()

    await screen.getByRole('button', { name: 'Restore as a draft' }).click()

    await expect
      .element(toasts().getByText('Restored march-delivery as a draft.'))
      .toBeVisible()
    await expect.poll(() => router.state.location.pathname).toBe(DRAFT_PAGE)
    await expect
      .element(screen.getByText('Draft', { exact: true }))
      .toBeVisible()
    const [asItWas, asDraft] = requestsTo(fetch, RESTORE_SUBITEM).map(
      (request) => new URL(request.url).search,
    )
    expect([asItWas, asDraft]).toEqual(['', '?asDraft=true'])
  })

  it('goes to its page, once it isn’t in the trash', async () => {
    stubSubitemTrash(SUBITEM)

    const { screen, router } = await renderRoute(TRASHED_PAGE)

    await expect
      .element(screen.getByRole('button', { name: 'Edit' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe(SUBITEM_PAGE)
  })

  it('is where a draft’s page goes, once the draft is in the trash', async () => {
    stubSubitemTrash({ ...TRASHED, draft: true })

    const { screen, router } = await renderRoute(DRAFT_PAGE)

    await expect.element(screen.getByText(/^In the trash since /)).toBeVisible()
    expect(router.state.location.pathname).toBe(TRASHED_PAGE)
  })

  it('says so when the business item has no subitem with the ID', async () => {
    stubApi({
      [LIST_ITEMS]: () => businessItems(ITEM),
      [GET_SUBITEM]: () => problem(404, 'notFound'),
    })

    const { screen } = await renderRoute(TRASHED_PAGE)

    await expect
      .element(screen.getByRole('heading', { name: 'Subitem not found' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: 'Subitem trash' }))
      .toHaveAttribute('href', TRASH_PAGE)
    await expectNoAccessibilityViolations(screen.container)
  })

  it('can’t be restored while its business item is in the trash', async () => {
    stubSubitemTrash(TRASHED, {}, TRASHED_ITEM)

    const { screen } = await renderRoute(
      `${TRASHED_ITEM_PAGE}/subitems/~/trash/${SUBITEM.id}`,
    )

    await expect
      .element(screen.getByText(/^In the trash since /))
      .toHaveTextContent(`In the trash since ${shown(DELETED_AT)}.`)
    await expect
      .element(screen.getByText(BUSINESS_ITEM_IN_TRASH_NOTE))
      .toBeVisible()
    expect(screen.getByRole('button', { name: 'Restore' }).all()).toHaveLength(
      0,
    )
  })
})

describe('a subitem write, once its business item is in the trash', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const REFUSAL =
    'The business item is in the trash, so its subitems can’t be added or changed. Restore it first.'

  it('says so when saving an edit', async () => {
    stubSubitemTrash(SUBITEM, {
      [PUT_SUBITEM]: () => problem(409, 'businessItemInTrash'),
    })
    const { screen } = await renderRoute(SUBITEM_PAGE)
    await screen.getByRole('button', { name: 'Edit' }).click()

    await screen.getByRole('textbox', { name: 'Name' }).fill('Late delivery')
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect.element(screen.getByRole('alert')).toHaveTextContent(REFUSAL)
  })

  it('says so when restoring a trashed subitem', async () => {
    stubSubitemTrash(TRASHED, {
      [RESTORE_SUBITEM]: () => problem(409, 'businessItemInTrash'),
    })
    const { screen } = await renderRoute(TRASHED_PAGE)

    await screen.getByRole('button', { name: 'Restore' }).click()

    await expect.element(screen.getByRole('alert')).toHaveTextContent(REFUSAL)
  })

  it('says so when deleting, then no longer finds the business item at its canonical ID, once its page loads again', async () => {
    let item: BusinessItem = ITEM
    stubSubitemTrash(SUBITEM, {
      // The list by canonical ID leaves out the trash.
      [LIST_ITEMS]: () =>
        businessItems(...(item.deletedAt === null ? [item] : [])),
      [GET_ITEM]: () => Response.json(item),
      [DELETE_SUBITEM]: () => {
        item = TRASHED_ITEM
        return problem(409, 'businessItemInTrash')
      },
    })
    const { screen, router } = await renderRoute(SUBITEM_PAGE)

    await screen.getByRole('button', { name: 'Delete' }).click()

    await expect.element(screen.getByRole('alert')).toHaveTextContent(REFUSAL)
    await expect
      .element(screen.getByRole('heading', { name: 'March delivery' }))
      .toBeVisible()
    // Rather than showing it as it was, from what's cached, as its page does when it
    // loads it again.
    await router.navigate({ to: '/business-items/~/trash' })
    await router.navigate({
      to: '/business-items/$canonicalId',
      params: { canonicalId: 'widget-1' },
    })
    await expect
      .element(screen.getByRole('heading', { name: 'Business item not found' }))
      .toBeVisible()
  })
})
