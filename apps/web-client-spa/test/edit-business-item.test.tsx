import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BusinessItem } from '../src/business-item-form.ts'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import { renderRoute } from './support/render-route.tsx'
import {
  ANTIFORGERY_TOKEN,
  badGateway,
  businessItems,
  ITEM,
  problem,
  requestsTo,
  stubApi,
} from './support/stub-api.ts'

type Screen = Awaited<ReturnType<typeof renderRoute>>['screen']

const PUT = `PUT /api/business-items/${ITEM.id}`

const DRAFT: BusinessItem = {
  ...ITEM,
  draft: true,
  name: null,
  start: null,
  end: null,
  measure: null,
  rank: null,
  tier: null,
  notes: null,
}

const EDITED: BusinessItem = { ...ITEM, name: 'Edited widget', version: 4 }

// Stands in for the API, which finds `item`, then what it answers a save with.
function stubEditing(
  answer: () => Response | Promise<Response> = () => Response.json(EDITED),
  item: BusinessItem = ITEM,
) {
  let found = item
  return stubApi({
    'GET /api/business-items': () => businessItems(found),
    [PUT]: async () => {
      const response = await answer()
      if (response.ok) {
        found = (await response.clone().json()) as BusinessItem
      }
      return response
    },
  })
}

async function startEditing(screen: Screen) {
  await screen.getByRole('button', { name: 'Edit' }).click()
  await expect
    .element(screen.getByRole('heading', { name: /^Edit / }))
    .toBeVisible()
}

describe('editing a BusinessItem', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('offers every field but the canonical ID, as it is', async () => {
    stubEditing()
    const { screen, router } = await renderRoute('/items/widget-1')

    await startEditing(screen)

    expect(router.state.location.pathname).toBe('/items/widget-1')
    await expect
      .element(screen.getByRole('heading', { name: 'Edit widget-1' }))
      .toHaveFocus()
    for (const [name, value] of [
      ['Name', 'Widget'],
      ['Measure', '12.5'],
      ['Rank', '3'],
      ['Notes (optional)', 'Fragile.\nKeep dry.'],
    ] as const) {
      await expect
        .element(screen.getByRole('textbox', { name }))
        .toHaveValue(value)
    }
    await expect
      .element(screen.getByRole('radio', { name: 'B', exact: true }))
      .toBeChecked()
    await expect
      .element(screen.getByRole('spinbutton', { name: /^day, Start/ }))
      .toHaveTextContent('17')
    await expect
      .element(screen.getByRole('checkbox', { name: 'Save as a draft' }))
      .not.toBeChecked()
    expect(
      screen.getByRole('textbox', { name: 'Canonical ID' }).all(),
    ).toHaveLength(0)
    await expectNoAccessibilityViolations(screen.container)
  })

  it('saves the changes, naming the version it edited, then shows the item', async () => {
    const fetch = stubEditing()
    const { screen } = await renderRoute('/items/widget-1')
    await startEditing(screen)

    await screen.getByRole('textbox', { name: 'Name' }).fill('Edited widget')
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'Edited widget' }))
      .toHaveFocus()
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Your changes are saved.')
    await expectNoAccessibilityViolations(screen.container)
    const [saved] = requestsTo(fetch, PUT)
    expect(saved?.headers.get('If-Match')).toBe('"3"')
    expect(saved?.headers.get('X-XSRF-TOKEN')).toBe(ANTIFORGERY_TOKEN)
    expect(await saved?.json()).toEqual({
      name: 'Edited widget',
      start: ITEM.start,
      end: ITEM.end,
      measure: '12.5',
      rank: 3,
      tier: 'B',
      notes: 'Fragile.\nKeep dry.',
      draft: false,
    })
  })

  it('names the newer version when edited again', async () => {
    const fetch = stubEditing()
    const { screen } = await renderRoute('/items/widget-1')
    await startEditing(screen)
    await screen.getByRole('button', { name: 'Save' }).click()
    await expect
      .element(screen.getByRole('heading', { name: 'Edited widget' }))
      .toBeVisible()

    await startEditing(screen)
    await screen.getByRole('button', { name: 'Save' }).click()

    await vi.waitFor(() => {
      expect(
        requestsTo(fetch, PUT).map((request) =>
          request.headers.get('If-Match'),
        ),
      ).toEqual(['"3"', '"4"'])
    })
  })

  // Otherwise a newer version that arrives meanwhile would be overwritten unknowingly.
  it('names the version that it started from, whatever is fetched meanwhile', async () => {
    let found: BusinessItem = ITEM
    const fetch = stubApi({
      'GET /api/business-items': () => businessItems(found),
      [PUT]: () => Response.json(EDITED),
    })
    const { screen, queryClient } = await renderRoute('/items/widget-1')
    await startEditing(screen)

    found = { ...ITEM, name: 'Changed elsewhere', version: 9 }
    await queryClient.refetchQueries({ queryKey: ['businessItems'] })
    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .toHaveValue('Widget')
    await screen.getByRole('button', { name: 'Save' }).click()

    await vi.waitFor(() => {
      expect(requestsTo(fetch, PUT)[0]?.headers.get('If-Match')).toBe('"3"')
    })
  })

  it('keeps what the user entered when a background fetch fails', async () => {
    let respond = () => businessItems(ITEM)
    stubApi({ 'GET /api/business-items': () => respond() })
    const { screen, queryClient } = await renderRoute('/items/widget-1')
    await startEditing(screen)
    await screen.getByRole('textbox', { name: 'Name' }).fill('Edited widget')

    respond = badGateway
    await queryClient.refetchQueries({ queryKey: ['businessItems'] })

    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .toHaveValue('Edited widget')
  })

  it('says that the item changed elsewhere, keeping what the user entered', async () => {
    stubEditing(() => problem(412, 'preconditionFailed'))
    const { screen } = await renderRoute('/items/widget-1')
    await startEditing(screen)

    await screen.getByRole('textbox', { name: 'Name' }).fill('Edited widget')
    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'This item changed after you started editing it, so your changes weren’t saved. Cancel to see the newer version, then edit it again.',
      )
    await expect
      .element(screen.getByRole('textbox', { name: 'Name' }))
      .toHaveValue('Edited widget')
    await expectNoAccessibilityViolations(screen.container)
  })

  it('shows the item as it is now when cancelled, saving nothing', async () => {
    let found: BusinessItem = ITEM
    const fetch = stubApi({
      'GET /api/business-items': () => businessItems(found),
    })
    const { screen } = await renderRoute('/items/widget-1')
    await startEditing(screen)
    await screen.getByRole('textbox', { name: 'Name' }).fill('Edited widget')

    found = { ...ITEM, name: 'Changed elsewhere', version: 9 }
    await screen.getByRole('button', { name: 'Cancel' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'Changed elsewhere' }))
      .toBeVisible()
    expect(requestsTo(fetch, PUT)).toEqual([])
    expect(screen.getByText('Your changes are saved.').all()).toHaveLength(0)
  })

  it('shows each mistake by its field, and sends nothing', async () => {
    const fetch = stubEditing()
    const { screen } = await renderRoute('/items/widget-1')
    await startEditing(screen)

    await screen.getByRole('textbox', { name: 'Name' }).fill('')
    await screen.getByRole('textbox', { name: 'Rank' }).fill('2.5')
    await screen.getByRole('button', { name: 'Save' }).click()

    const name = screen.getByRole('textbox', { name: 'Name' })
    await expect.element(name).toHaveAccessibleDescription(/Enter a name\./)
    await expect.element(name).toHaveFocus()
    await expect
      .element(screen.getByRole('textbox', { name: 'Rank' }))
      .toHaveAccessibleDescription(/Enter a whole number/)
    expect(requestsTo(fetch, PUT)).toEqual([])
  })

  it('shows what the API refused by its field', async () => {
    stubEditing(() =>
      problem(400, 'badRequest', {
        errors: { rank: ['Another item in your team has this rank.'] },
        errorCodes: { rank: ['taken'] },
      }),
    )
    const { screen } = await renderRoute('/items/widget-1')
    await startEditing(screen)

    await screen.getByRole('button', { name: 'Save' }).click()

    await expect
      .element(screen.getByRole('textbox', { name: 'Rank' }))
      .toHaveAccessibleDescription(/Another item in your team has this rank\./)
  })

  it('requires a draft’s empty fields once its flag is cleared', async () => {
    const fetch = stubEditing(undefined, DRAFT)
    const { screen } = await renderRoute('/items/widget-1')
    await startEditing(screen)
    await expect
      .element(screen.getByRole('checkbox', { name: 'Save as a draft' }))
      .toBeChecked()

    await screen.getByText('Save as a draft', { exact: true }).click()

    await expect
      .element(screen.getByRole('textbox', { name: 'Measure' }))
      .toHaveAccessibleDescription(/Enter a measure\./)
    expect(requestsTo(fetch, PUT)).toEqual([])
  })
})
