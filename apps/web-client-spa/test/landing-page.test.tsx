import { expectNoAccessibilityViolations } from '@bryandrenner/browser-testing/accessibility'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderRoute } from './support/render-route.tsx'
import { badGateway, calls, me, stubApi } from './support/stub-api.ts'

const MORNING = new Date(2026, 0, 15, 9)
const AFTERNOON = new Date(2026, 0, 15, 15)

describe('the landing view', () => {
  beforeEach(() => {
    // Only the clock, so that promises and timers run as usual.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(MORNING)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('greets the user by their display name, as the API knows them', async () => {
    const fetch = stubApi({ 'GET /api/internal/me': () => me() })

    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good morning, Ada')
    expect(calls(fetch)).toEqual([
      'GET /api/internal/join',
      'GET /api/internal/me',
    ])
  })

  it('greets the user for the part of the day in their time zone', async () => {
    vi.setSystemTime(AFTERNOON)
    stubApi({ 'GET /api/internal/me': () => me() })

    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('heading', { name: 'B2C Starter' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good afternoon, Ada')
  })

  it('says that the greeting is loading until the API answers', async () => {
    const { promise, resolve } = Promise.withResolvers<Response>()
    stubApi({ 'GET /api/internal/me': () => promise })

    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Loading the greeting…')

    resolve(me())

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good morning, Ada')
  })

  it('offers nothing that the navigation repeats, once greeted', async () => {
    stubApi({ 'GET /api/internal/me': () => me() })

    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good morning, Ada')
    const main = screen.getByRole('main')
    expect(main.getByRole('link').all()).toHaveLength(0)
    expect(main.getByRole('button').all()).toHaveLength(0)
  })

  it('alerts the user, keeping the page, and offers to try again, when the BFF cannot reach the API', async () => {
    stubApi({ 'GET /api/internal/me': badGateway })

    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        "We couldn't load the greeting. Please try again in a moment.",
      )
    await expect
      .element(screen.getByRole('button', { name: 'Try again' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('heading', { name: 'B2C Starter' }))
      .toBeVisible()
  })

  it('alerts the user when the BFF cannot be reached', async () => {
    stubApi({
      'GET /api/internal/me': () =>
        Promise.reject(new TypeError('Failed to fetch')),
    })

    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        "We couldn't load the greeting. Please try again in a moment.",
      )
  })

  it('recovers when the user tries again after the API returns', async () => {
    let respond = badGateway
    stubApi({ 'GET /api/internal/me': () => respond() })
    const { screen } = await renderRoute('/')
    await expect.element(screen.getByRole('alert')).toBeVisible()

    respond = () => me()
    await screen.getByRole('button', { name: 'Try again' }).click()

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good morning, Ada')
    await expect.element(screen.getByRole('alert')).not.toBeInTheDocument()
    await expect
      .element(screen.getByRole('button', { name: 'Try again' }))
      .not.toBeInTheDocument()
  })

  it('has no accessibility violations once greeted', async () => {
    stubApi({ 'GET /api/internal/me': () => me() })
    const { screen } = await renderRoute('/')
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good morning, Ada')

    await expectNoAccessibilityViolations(screen.container)
  })

  it('has no accessibility violations while loading', async () => {
    stubApi({ 'GET /api/internal/me': () => new Promise(() => undefined) })
    const { screen } = await renderRoute('/')
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Loading the greeting…')

    await expectNoAccessibilityViolations(screen.container)
  })

  it('has no accessibility violations when the API is unavailable', async () => {
    stubApi({ 'GET /api/internal/me': badGateway })
    const { screen } = await renderRoute('/')
    await expect.element(screen.getByRole('alert')).toBeVisible()

    await expectNoAccessibilityViolations(screen.container)
  })
})
