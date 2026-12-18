import { expectNoAccessibilityViolations } from '@workspace/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import type { BusinessItem } from '../src/business-items/business-item.ts'
import { renderRoute } from './support/render-route.tsx'
import {
  businessItems,
  ITEM,
  requestsTo,
  stubApi,
  SUBITEM,
  subitems,
} from './support/stub-api.ts'

const LIST = 'GET /api/business-items'
const LIST_SUBITEMS = `GET /api/business-items/${ITEM.id}/subitems`
const STORAGE_KEY = 'businessItems.list.columns'

type Screen = Awaited<ReturnType<typeof renderRoute>>['screen']

// The menu of a table's columns, opened from its toolbar.
async function openColumnsMenu(screen: Screen) {
  await screen.getByRole('button', { name: 'Columns' }).click()
  return page.getByRole('menu')
}

function columnHeaders(screen: Screen) {
  return screen
    .getByRole('columnheader')
    .all()
    .map((header) => header.element().textContent)
}

// As the table shows a time, in the browser's time zone and the `en` locale.
const shown = (time: string) =>
  new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(time))

describe('the business items list’s columns', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('start without when each item was added and last changed, and without a reset', async () => {
    stubApi({ [LIST]: () => businessItems(ITEM) })
    const { screen } = await renderRoute('/business-items')

    await expect
      .element(screen.getByRole('grid', { name: 'Business items' }))
      .toBeVisible()
    expect(columnHeaders(screen)).toEqual([
      'Canonical ID',
      'Name',
      'Start',
      'End',
      'Measure',
      'Rank',
      'Tier',
    ])
    expect(
      screen.getByRole('button', { name: 'Reset table' }).all(),
    ).toHaveLength(0)
  })

  it('show one that the user chooses, keep the choice, and reset it', async () => {
    stubApi({ [LIST]: () => businessItems(ITEM) })
    const { screen } = await renderRoute('/business-items')

    const menu = await openColumnsMenu(screen)
    await menu.getByRole('menuitemcheckbox', { name: 'Added' }).click()
    await expect
      .element(menu.getByRole('menuitemcheckbox', { name: 'Added' }))
      .toHaveAttribute('aria-checked', 'true')
    await expectNoAccessibilityViolations(screen.container)
    await userEvent.keyboard('{Escape}')

    await expect
      .element(screen.getByRole('columnheader', { name: 'Added' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('gridcell', { name: shown(ITEM.createdAt) }))
      .toBeVisible()
    expect(
      JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null'),
    ).toEqual({ shown: ['createdAt'], hidden: [], widths: {} })
    const reset = screen.getByRole('button', { name: 'Reset table' })
    await expectNoAccessibilityViolations(screen.container)

    await reset.click()

    expect(
      screen.getByRole('columnheader', { name: 'Added' }).all(),
    ).toHaveLength(0)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull()
    // The button that had the focus is gone.
    await expect
      .element(screen.getByRole('button', { name: 'Columns' }))
      .toHaveFocus()
  })

  it('start as the user last left them, in this browser', async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ shown: ['updatedAt'], hidden: ['rank'], widths: {} }),
    )
    stubApi({ [LIST]: () => businessItems(ITEM) })
    const { screen } = await renderRoute('/business-items')

    await expect
      .element(screen.getByRole('columnheader', { name: 'Last changed' }))
      .toBeVisible()
    expect(columnHeaders(screen)).not.toContain('Rank')
    await expect
      .element(screen.getByRole('button', { name: 'Reset table' }))
      .toBeVisible()
  })

  it('hide one from its own menu', async () => {
    stubApi({ [LIST]: () => businessItems(ITEM) })
    const { screen } = await renderRoute('/business-items')

    await screen.getByRole('button', { name: 'Rank column options' }).click()
    await page.getByRole('menuitem', { name: 'Hide column' }).click()

    expect(columnHeaders(screen)).not.toContain('Rank')
    await expect
      .element(screen.getByRole('button', { name: 'Reset table' }))
      .toBeVisible()
  })

  it('never hide the canonical ID, which names each row', async () => {
    stubApi({ [LIST]: () => businessItems(ITEM) })
    const { screen } = await renderRoute('/business-items')

    const menu = await openColumnsMenu(screen)

    const canonicalId = menu.getByRole('menuitemcheckbox', {
      name: 'Canonical ID',
    })
    await expect.element(canonicalId).toHaveAttribute('aria-checked', 'true')
    await expect.element(canonicalId).toHaveAttribute('aria-disabled', 'true')
    await userEvent.keyboard('{Escape}')
    await screen
      .getByRole('button', { name: 'Canonical ID column options' })
      .click()
    expect(
      page.getByRole('menuitem', { name: 'Hide column' }).all(),
    ).toHaveLength(0)
  })

  it.each([
    ['Added', 'createdAt'],
    ['Last changed', 'updatedAt'],
  ])(
    'sort the list by %s, once it’s shown, keeping it in the URL',
    async (label, field) => {
      const fetch = stubApi({ [LIST]: () => businessItems(ITEM) })
      const { screen, router } = await renderRoute('/business-items')
      const menu = await openColumnsMenu(screen)
      await menu.getByRole('menuitemcheckbox', { name: label }).click()
      await userEvent.keyboard('{Escape}')

      await screen.getByRole('columnheader', { name: label }).click()

      await vi.waitFor(() => {
        const request = requestsTo(fetch, LIST).at(-1)
        expect(new URL(request?.url ?? '').searchParams.get('sort')).toBe(field)
      })
      expect(router.state.location.search).toEqual({ sort: field })
    },
  )

  it('sort from a column’s menu, by the keyboard too', async () => {
    stubApi({ [LIST]: () => businessItems(ITEM) })
    const { screen, router } = await renderRoute('/business-items')

    await screen.getByRole('button', { name: 'Name column options' }).click()
    await page.getByRole('menuitem', { name: 'Sort descending' }).click()

    await expect
      .element(screen.getByRole('columnheader', { name: 'Name' }))
      .toHaveAttribute('aria-sort', 'descending')
    expect(router.state.location.search).toEqual({ sort: '-name' })
  })

  it('keep a column’s width once the user resizes it, until the table is reset', async () => {
    stubApi({ [LIST]: () => businessItems(ITEM) })
    const { screen } = await renderRoute('/business-items')
    const name = screen.getByRole('columnheader', { name: 'Name' })
    await expect.element(name).toBeVisible()
    const before = name.element().getBoundingClientRect().width

    await screen.getByRole('button', { name: 'Name column options' }).click()
    await page.getByRole('menuitem', { name: 'Resize column' }).click()
    // Its resizer has the focus, and takes the arrow keys.
    await vi.waitFor(() => {
      expect(document.activeElement).toHaveAccessibleName('Resize column Name')
    })
    await userEvent.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}{Enter}')

    await vi.waitFor(() => {
      expect(name.element().getBoundingClientRect().width).toBeGreaterThan(
        before,
      )
    })
    const kept = JSON.parse(
      window.localStorage.getItem(STORAGE_KEY) ?? 'null',
    ) as { widths?: Record<string, unknown> } | null
    expect(typeof kept?.widths?.['name']).toBe('number')

    await screen.getByRole('button', { name: 'Reset table' }).click()

    await vi.waitFor(() => {
      expect(name.element().getBoundingClientRect().width).toBeCloseTo(
        before,
        0,
      )
    })
  })

  it('aren’t offered while there are no items', async () => {
    stubApi({ [LIST]: () => businessItems() })
    const { screen } = await renderRoute('/business-items')

    await expect
      .element(screen.getByText('You have no finished business items yet.'))
      .toBeVisible()
    expect(screen.getByRole('button', { name: 'Columns' }).all()).toHaveLength(
      0,
    )
  })
})

describe('a business item’s subitems’ columns', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('show when each was added, once chosen, for every business item', async () => {
    const other: BusinessItem = {
      ...ITEM,
      id: '0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e39',
      canonicalId: 'widget-9',
    }
    stubApi({
      [LIST]: ({ url }) =>
        new URL(url).searchParams.get('canonicalId') === 'widget-9'
          ? businessItems(other)
          : businessItems(ITEM),
      [LIST_SUBITEMS]: () => subitems(SUBITEM),
      [`GET /api/business-items/${other.id}/subitems`]: () => subitems(SUBITEM),
    })
    const { screen, router } = await renderRoute('/business-items/widget-1')
    const subitemsTable = screen.getByRole('grid', { name: 'Subitems' })
    await expect.element(subitemsTable).toBeVisible()

    const menu = await openColumnsMenu(screen)
    await menu.getByRole('menuitemcheckbox', { name: 'Added' }).click()
    await userEvent.keyboard('{Escape}')
    await expect
      .element(subitemsTable.getByRole('columnheader', { name: 'Added' }))
      .toBeVisible()

    await router.navigate({
      to: '/business-items/$canonicalId',
      params: { canonicalId: 'widget-9' },
    })

    await expect
      .element(
        screen
          .getByRole('grid', { name: 'Subitems' })
          .getByRole('columnheader', { name: 'Added' }),
      )
      .toBeVisible()
  })
})
