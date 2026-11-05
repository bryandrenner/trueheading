import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import { renderRoute } from './support/render-route.tsx'

const MORNING = new Date(2026, 0, 15, 9)
const AFTERNOON = new Date(2026, 0, 15, 15)

describe('the home page', () => {
  beforeEach(() => {
    // Only the date, since the page's other timers should run as usual.
    vi.useFakeTimers({ toFake: ['Date'], now: MORNING })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('greets the visitor for the part of the day', async () => {
    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('heading', { name: 'B2C Starter' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good morning')
  })

  it('refreshes the greeting when asked', async () => {
    const { screen } = await renderRoute('/')

    vi.setSystemTime(AFTERNOON)
    await screen.getByRole('button', { name: 'Refresh the greeting' }).click()

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good afternoon')
  })

  it('has no accessibility violations', async () => {
    const { screen } = await renderRoute('/')

    await expectNoAccessibilityViolations(screen.container)
  })
})
