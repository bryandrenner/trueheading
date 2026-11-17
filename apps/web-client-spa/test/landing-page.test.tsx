import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import { renderRoute } from './support/render-route.tsx'
import {
  apiPaths,
  badGateway,
  CALLER,
  me,
  SIGNED_IN_USER,
  stubApi,
} from './support/stub-api.ts'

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

  it('asks the BFF who is signed in, as the API sees them', async () => {
    const fetch = stubApi(me)

    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good morning, someone@example.test')
    expect(apiPaths(fetch)).toEqual(['/api/internal/me'])
  })

  it('greets the user for the part of the day in their time zone', async () => {
    vi.setSystemTime(AFTERNOON)
    stubApi(me)

    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('heading', { name: 'B2C Starter' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good afternoon, someone@example.test')
  })

  it('greets the user by their subject if the API knows no email', async () => {
    stubApi(() => me({ ...CALLER, email: null }))

    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent(`Good morning, ${CALLER.subject}`)
  })

  it('says that the greeting is loading until the API answers', async () => {
    const { promise, resolve } = Promise.withResolvers<Response>()
    stubApi(() => promise)

    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Loading the greeting…')

    resolve(me())

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good morning, someone@example.test')
  })

  it('refreshes the greeting when asked', async () => {
    const fetch = stubApi(me)
    const { screen } = await renderRoute('/')
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good morning, someone@example.test')

    fetch.mockImplementation(() =>
      Promise.resolve(me({ ...CALLER, email: 'someone.else@example.test' })),
    )
    await screen.getByRole('button', { name: 'Refresh the greeting' }).click()

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good morning, someone.else@example.test')
  })

  it('alerts the user, keeping the page, when the BFF cannot reach the API', async () => {
    stubApi(badGateway)

    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        "We couldn't load the greeting. Please try again in a moment.",
      )
    await expect
      .element(screen.getByRole('heading', { name: 'B2C Starter' }))
      .toBeVisible()
  })

  it('alerts the user when the BFF cannot be reached', async () => {
    stubApi(() => Promise.reject(new TypeError('Failed to fetch')))

    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        "We couldn't load the greeting. Please try again in a moment.",
      )
  })

  it('recovers when the user refreshes after the API returns', async () => {
    const fetch = stubApi(badGateway)
    const { screen } = await renderRoute('/')
    await expect.element(screen.getByRole('alert')).toBeVisible()

    fetch.mockImplementation(() => Promise.resolve(me()))
    await screen.getByRole('button', { name: 'Refresh the greeting' }).click()

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good morning, someone@example.test')
    await expect.element(screen.getByRole('alert')).not.toBeInTheDocument()
  })

  it('signs out at the BFF, naming the session', async () => {
    stubApi(me)
    const { leavePage, screen } = await renderRoute('/')

    await screen.getByRole('button', { name: 'Sign out' }).click()

    expect(leavePage).toHaveBeenCalledWith(SIGNED_IN_USER.signOutUrl)
  })

  it('has no accessibility violations once greeted', async () => {
    stubApi(me)
    const { screen } = await renderRoute('/')
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good morning, someone@example.test')

    await expectNoAccessibilityViolations(screen.container)
  })

  it('has no accessibility violations while loading', async () => {
    stubApi(() => new Promise(() => undefined))
    const { screen } = await renderRoute('/')
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Loading the greeting…')

    await expectNoAccessibilityViolations(screen.container)
  })

  it('has no accessibility violations when the API is unavailable', async () => {
    stubApi(badGateway)
    const { screen } = await renderRoute('/')
    await expect.element(screen.getByRole('alert')).toBeVisible()

    await expectNoAccessibilityViolations(screen.container)
  })
})
