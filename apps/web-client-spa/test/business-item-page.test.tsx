import { expectNoAccessibilityViolations } from '@workspace/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { expectOnTheLineAfter } from './support/layout.ts'
import { renderRoute } from './support/render-route.tsx'
import { badGateway, businessItems, ITEM, stubApi } from './support/stub-api.ts'

// As the page shows a time, in the browser's time zone and the `en` locale.
const shown = (time: string) =>
  new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(time))

describe('a BusinessItem', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('is found by its canonical ID, and shows every field', async () => {
    const fetch = stubApi({
      'GET /api/business-items': () => businessItems(ITEM),
    })

    const { screen } = await renderRoute('/business-items/WIDGET-1')

    await expect
      .element(screen.getByRole('heading', { name: 'Widget' }))
      .toBeVisible()
    const [found] = fetch.mock.calls
      .map(([input]) => input)
      .filter((input) => input instanceof Request)
      .filter(
        (request) => new URL(request.url).pathname === '/api/business-items',
      )
    expect(new URL(found?.url ?? '').searchParams.get('canonicalId')).toBe(
      'WIDGET-1',
    )
    for (const [term, definition] of [
      ['Canonical ID', 'widget-1'],
      ['Start', shown(ITEM.start)],
      ['End', shown(ITEM.end)],
      ['Measure', '12.5'],
      ['Rank', '3'],
      ['Tier', 'B'],
      ['Notes', 'Fragile.\nKeep dry.'],
      ['Added', `${shown(ITEM.createdAt)}, on iPhone · Safari`],
      ['Last changed', shown(ITEM.updatedAt)],
    ] as const) {
      await expect
        .element(screen.getByRole('term').filter({ hasText: term }).first())
        .toBeVisible()
      await expect
        .element(
          screen
            .getByRole('definition')
            .filter({ hasText: definition })
            .first(),
        )
        .toBeVisible()
    }
    await expectNoAccessibilityViolations(screen.container)
  })

  it('marks a draft as one in text, at its page among the drafts, and shows what it leaves out as not set', async () => {
    stubApi({
      [`GET /api/business-items/${ITEM.id}`]: () =>
        Response.json({
          ...ITEM,
          draft: true,
          name: null,
          start: null,
          end: null,
          measure: null,
          rank: null,
          tier: null,
          notes: null,
        }),
    })

    const { screen } = await renderRoute(`/business-items/~/drafts/${ITEM.id}`)

    // Named by its canonical ID, since it has no name.
    await expect
      .element(screen.getByRole('heading', { name: 'widget-1' }))
      .toBeVisible()
    await expect
      .element(screen.getByText('Draft', { exact: true }))
      .toBeVisible()
    for (const term of ['Start', 'End', 'Measure', 'Rank', 'Tier']) {
      await expect
        .element(screen.getByRole('term').filter({ hasText: term }).first())
        .toBeVisible()
    }
    expect(
      screen.getByRole('definition').filter({ hasText: 'Not set' }).all(),
    ).toHaveLength(5)
    await expectNoAccessibilityViolations(screen.container)
  })

  it('doesn’t mark an item that isn’t a draft', async () => {
    stubApi({ 'GET /api/business-items': () => businessItems(ITEM) })

    const { screen } = await renderRoute('/business-items/widget-1')

    await expect
      .element(screen.getByRole('heading', { name: 'Widget' }))
      .toBeVisible()
    expect(screen.getByText('Draft', { exact: true }).all()).toHaveLength(0)
  })

  it('puts Edit and Delete on its heading’s line, at its end, on a wide screen', async () => {
    await page.viewport(1280, 800)
    stubApi({ 'GET /api/business-items': () => businessItems(ITEM) })

    const { screen } = await renderRoute('/business-items/widget-1')

    const heading = screen.getByRole('heading', { name: 'Widget' })
    await expect.element(heading).toBeVisible()
    expectOnTheLineAfter(heading, [
      screen.getByRole('button', { name: 'Edit' }),
      screen.getByRole('button', { name: 'Delete' }),
    ])
  })

  it('says so when no finished item has the canonical ID, offering the drafts, the trash, and to add one', async () => {
    stubApi({ 'GET /api/business-items': () => businessItems() })

    const { screen } = await renderRoute('/business-items/widget-9')

    await expect
      .element(screen.getByRole('heading', { name: 'Business item not found' }))
      .toBeVisible()
    await expect
      .element(
        screen.getByText(
          'No finished business item of yours has the canonical ID widget-9. Look among your drafts, or, if you deleted it, in the trash.',
        ),
      )
      .toBeVisible()
    await expect
      .element(screen.getByRole('link', { name: 'drafts' }))
      .toHaveAttribute('href', '/business-items/~/drafts')
    await expect
      .element(screen.getByRole('link', { name: 'trash' }))
      .toHaveAttribute('href', '/business-items/~/trash')
    await expect
      .element(screen.getByRole('link', { name: 'Add a business item' }))
      .toHaveAttribute('href', '/business-items/~/new')
    await expectNoAccessibilityViolations(screen.container)
  })

  it('alerts the user, and tries again when asked, when the API fails', async () => {
    let respond = badGateway
    stubApi({ 'GET /api/business-items': () => respond() })
    const { screen } = await renderRoute('/business-items/widget-1')
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        "We couldn't load this page. Please try again in a moment.",
      )
    await expectNoAccessibilityViolations(screen.container)

    respond = () => businessItems(ITEM)
    await screen.getByRole('button', { name: 'Try again' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'Widget' }))
      .toBeVisible()
  })
})
