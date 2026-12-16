import { expectNoAccessibilityViolations } from '@workspace/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BusinessItem } from '../src/business-items/business-item.ts'
import { renderRoute } from './support/render-route.tsx'
import { businessItems, ITEM, stubApi } from './support/stub-api.ts'

type Screen = Awaited<ReturnType<typeof renderRoute>>['screen']

const TRASHED: BusinessItem = {
  ...ITEM,
  version: 4,
  deletedAt: '2026-11-18T09:15:00+00:00',
}

// The page's own links, rather than the navigation's, which has a "Business items" too.
const page = (screen: Screen) => screen.getByRole('main')

// The page's back link, which names the page that it goes to, above its heading.
async function expectBackLink(
  screen: Screen,
  { name, href, heading }: { name: string; href: string; heading: string },
) {
  // The first, since an item's subitems link to their own drafts and trash too, named
  // Drafts and Trash, below its heading.
  const link = page(screen).getByRole('link', { name, exact: true }).first()
  const title = page(screen).getByRole('heading', { level: 1, name: heading })
  await expect.element(title).toBeVisible()
  await expect.element(link).toHaveAttribute('href', href)
  expect(
    link.element().compareDocumentPosition(title.element()) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy()
}

describe('the business items pages’ links', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('offer the trash, on the list, as a link beside the button that adds an item', async () => {
    stubApi({ 'GET /api/business-items': () => businessItems(ITEM) })

    const { screen } = await renderRoute('/business-items')

    await expect
      .element(page(screen).getByRole('link', { name: 'Trash' }))
      .toHaveAttribute('href', '/business-items/~/trash')
    await expect
      .element(page(screen).getByRole('link', { name: 'Add a business item' }))
      .toHaveAttribute('href', '/business-items/~/new')
  })

  it('lead from an item back to the list, and to nothing that the navigation has', async () => {
    stubApi({ 'GET /api/business-items': () => businessItems(ITEM) })

    const { screen, router } = await renderRoute('/business-items/widget-1')

    await expectBackLink(screen, {
      name: 'Business items',
      href: '/business-items',
      heading: 'Widget',
    })
    expect(
      page(screen)
        .getByRole('link', { name: 'Add another business item' })
        .all(),
    ).toHaveLength(0)
    expect(
      page(screen).getByRole('link', { name: 'Business items' }).all(),
    ).toHaveLength(1)
    await expectNoAccessibilityViolations(screen.container)

    await page(screen).getByRole('link', { name: 'Business items' }).click()

    await expect
      .element(screen.getByRole('grid', { name: 'Business items' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/business-items')
  })

  it('lead back to the list as the user last sorted and filtered it in the tab', async () => {
    stubApi({ 'GET /api/business-items': () => businessItems(ITEM) })
    const { screen, router } = await renderRoute(
      '/business-items?sort=-name&tier=B',
    )
    await page(screen).getByRole('link', { name: 'widget-1' }).click()
    await expect
      .element(screen.getByRole('heading', { name: 'Widget' }))
      .toBeVisible()

    await page(screen).getByRole('link', { name: 'Business items' }).click()

    await expect
      .element(screen.getByRole('grid', { name: 'Business items' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/business-items')
    expect(router.state.location.search).toEqual({ sort: '-name', tier: 'B' })
  })

  it('lead from a trashed item back to the trash, which it no longer repeats', async () => {
    stubApi({
      [`GET /api/business-items/${TRASHED.id}`]: () => Response.json(TRASHED),
    })

    const { screen } = await renderRoute(
      `/business-items/~/trash/${TRASHED.id}`,
    )

    await expectBackLink(screen, {
      name: 'Trash',
      href: '/business-items/~/trash',
      heading: 'Widget',
    })
    // The subitems' own Trash link goes to theirs, rather than the items'.
    expect(
      page(screen)
        .getByRole('link', { name: 'Trash' })
        .all()
        .filter(
          (link) =>
            link.element().getAttribute('href') === '/business-items/~/trash',
        ),
    ).toHaveLength(1)
    await expectNoAccessibilityViolations(screen.container)
  })

  it('lead back to the list while editing an item', async () => {
    stubApi({ 'GET /api/business-items': () => businessItems(ITEM) })
    const { screen } = await renderRoute('/business-items/widget-1')

    await screen.getByRole('button', { name: 'Edit' }).click()

    await expectBackLink(screen, {
      name: 'Business items',
      href: '/business-items',
      heading: 'Edit widget-1',
    })
    await expectNoAccessibilityViolations(screen.container)
  })

  it('lead from the new item’s page back to the list, as Cancel does', async () => {
    stubApi({ 'GET /api/business-items': () => businessItems(ITEM) })
    const { screen, router } = await renderRoute('/business-items?tier=A')
    await page(screen)
      .getByRole('link', { name: 'Add a business item' })
      .click()

    await expectBackLink(screen, {
      name: 'Business items',
      href: '/business-items?tier=A',
      heading: 'Add a business item',
    })
    await expectNoAccessibilityViolations(screen.container)

    await page(screen).getByRole('link', { name: 'Cancel' }).click()

    await expect
      .element(screen.getByRole('grid', { name: 'Business items' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/business-items')
    expect(router.state.location.search).toEqual({ tier: 'A' })
  })

  it('lead from the trash back to the list, once', async () => {
    stubApi({ 'GET /api/business-items': () => businessItems(TRASHED) })

    const { screen } = await renderRoute('/business-items/~/trash')

    await expectBackLink(screen, {
      name: 'Business items',
      href: '/business-items',
      heading: 'Trash',
    })
    expect(
      page(screen).getByRole('link', { name: 'Business items' }).all(),
    ).toHaveLength(1)
    await expectNoAccessibilityViolations(screen.container)
  })
})
