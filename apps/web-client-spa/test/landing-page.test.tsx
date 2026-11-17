import { afterEach, describe, expect, it, vi } from 'vitest'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import { renderRoute } from './support/render-route.tsx'
import {
  apiPaths,
  badGateway,
  greetingAt,
  SIGNED_IN_USER,
  stubApi,
} from './support/stub-api.ts'

const MORNING = new Date(2026, 0, 15, 9)
const AFTERNOON = new Date(2026, 0, 15, 15)

describe('the landing view', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('asks the BFF for the greeting', async () => {
    const fetch = stubApi(() => greetingAt(MORNING))

    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good morning')
    expect(apiPaths(fetch)).toEqual(['/api/internal/greeting'])
  })

  it("greets the visitor for the part of the day at the API's time", async () => {
    stubApi(() => greetingAt(AFTERNOON))

    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('heading', { name: 'B2C Starter' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good afternoon')
  })

  it('says that the greeting is loading until the API answers', async () => {
    const { promise, resolve } = Promise.withResolvers<Response>()
    stubApi(() => promise)

    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Loading the greeting…')

    resolve(greetingAt(MORNING))

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good morning')
  })

  it('refreshes the greeting when asked', async () => {
    const fetch = stubApi(() => greetingAt(MORNING))
    const { screen } = await renderRoute('/')
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good morning')

    fetch.mockImplementation(() => Promise.resolve(greetingAt(AFTERNOON)))
    await screen.getByRole('button', { name: 'Refresh the greeting' }).click()

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good afternoon')
  })

  it('alerts the visitor, keeping the page, when the BFF cannot reach the API', async () => {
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

  it('alerts the visitor when the BFF cannot be reached', async () => {
    stubApi(() => Promise.reject(new TypeError('Failed to fetch')))

    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        "We couldn't load the greeting. Please try again in a moment.",
      )
  })

  it('recovers when the visitor refreshes after the API returns', async () => {
    const fetch = stubApi(badGateway)
    const { screen } = await renderRoute('/')
    await expect.element(screen.getByRole('alert')).toBeVisible()

    fetch.mockImplementation(() => Promise.resolve(greetingAt(MORNING)))
    await screen.getByRole('button', { name: 'Refresh the greeting' }).click()

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good morning')
    await expect.element(screen.getByRole('alert')).not.toBeInTheDocument()
  })

  it("shows the signed-in user's email", async () => {
    stubApi(() => greetingAt(MORNING))

    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByText('Signed in as someone@example.test'))
      .toBeVisible()
  })

  it('signs out at the BFF, naming the session', async () => {
    stubApi(() => greetingAt(MORNING))
    const { leavePage, screen } = await renderRoute('/')

    await screen.getByRole('button', { name: 'Sign out' }).click()

    expect(leavePage).toHaveBeenCalledWith(SIGNED_IN_USER.signOutUrl)
  })

  it('has no accessibility violations once greeted', async () => {
    stubApi(() => greetingAt(MORNING))
    const { screen } = await renderRoute('/')
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Good morning')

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
