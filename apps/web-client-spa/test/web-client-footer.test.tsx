import { expectNoAccessibilityViolations } from '@bryandrenner/browser-testing/accessibility'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { renderRoute } from './support/render-route.tsx'
import {
  badGateway,
  calls,
  JOINED,
  joinStatus,
  NOT_JOINED,
  stubApi,
} from './support/stub-api.ts'

// Just after midnight on New Year's Day, in the browser's time zone, when it's still the
// year before in time zones to the west.
const NEW_YEARS_DAY = new Date(2027, 0, 1, 0, 30)

const LINKS = [
  ['Terms', JOINED.terms.url],
  ['Privacy', JOINED.privacyPolicy.url],
  ['B2C Starter website', JOINED.homepageUrl],
] as const

describe('the footer', () => {
  beforeEach(async () => {
    await page.viewport(1280, 800)
    // Only the clock, so that promises and timers run as usual.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NEW_YEARS_DAY)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('names the copyright’s holder and year, in the browser’s time zone', async () => {
    stubApi()
    const { screen } = await renderRoute('/')

    await expect
      .element(
        screen.getByRole('contentinfo').getByText('© 2027 B2C Starter', {
          exact: true,
        }),
      )
      .toBeVisible()
  })

  it('links to the terms, the privacy policy, and the homepage, in a new tab', async () => {
    stubApi()
    const { screen } = await renderRoute('/')
    const footer = screen.getByRole('contentinfo')

    for (const [name, url] of LINKS) {
      const link = footer.getByRole('link', {
        name: `${name} (opens in a new tab)`,
      })
      await expect.element(link).toHaveAttribute('href', url)
      await expect.element(link).toHaveAttribute('target', '_blank')
      await expect.element(link).toHaveAttribute('rel', 'noopener noreferrer')
    }
    await expectNoAccessibilityViolations(screen.container)
  })

  it('asks the API for nothing more than the page does', async () => {
    const fetch = stubApi()
    const { screen } = await renderRoute('/')

    await expect
      .element(
        screen.getByRole('contentinfo').getByRole('link', { name: /^Terms/ }),
      )
      .toBeVisible()
    expect(calls(fetch)).toEqual([
      'GET /api/internal/join',
      'GET /api/internal/me',
    ])
  })

  it('ends the join step', async () => {
    stubApi({ 'GET /api/internal/join': () => joinStatus(NOT_JOINED) })
    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('heading', { name: 'Join B2C Starter' }))
      .toBeVisible()
    await expect
      .element(
        screen.getByRole('contentinfo').getByRole('link', { name: /^Privacy/ }),
      )
      .toHaveAttribute('href', NOT_JOINED.privacyPolicy.url)
    await expectNoAccessibilityViolations(screen.container)
  })

  it('ends the not-found page', async () => {
    stubApi()
    const { screen } = await renderRoute('/no/such/route')

    await expect
      .element(screen.getByRole('heading', { name: 'Page not found' }))
      .toBeVisible()
    await expect
      .element(
        screen
          .getByRole('contentinfo')
          .getByRole('link', { name: /^B2C Starter website/ }),
      )
      .toHaveAttribute('href', JOINED.homepageUrl)
  })

  it('shows the copyright alone until the join status loads', async () => {
    stubApi({ 'GET /api/internal/join': () => badGateway() })
    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('button', { name: 'Try again' }))
      .toBeVisible()
    const footer = screen.getByRole('contentinfo')
    await expect
      .element(footer.getByText('© 2027 B2C Starter', { exact: true }))
      .toBeVisible()
    expect(footer.getByRole('link').elements()).toHaveLength(0)
  })

  it('sits at the bottom of the window on a short page', async () => {
    stubApi()
    const { screen } = await renderRoute('/no/such/route')
    const footer = screen.getByRole('contentinfo')

    await expect.element(footer).toBeVisible()
    expect(Math.round(footer.element().getBoundingClientRect().bottom)).toBe(
      window.innerHeight,
    )
  })
})
