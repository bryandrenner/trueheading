import { expectNoAccessibilityViolations } from '@workspace/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderRoute } from './support/render-route.tsx'
import {
  badGateway,
  me,
  SIGNED_IN_USER,
  stubApi,
  unauthorized,
} from './support/stub-api.ts'

describe('a route that needs sign-in', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('sends a signed-out browser to sign in, then back to the same route', async () => {
    stubApi({ 'GET /api/internal/me': () => me() }, null)

    const { leavePage, screen } = await renderRoute('/?tier=gold#top')

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Taking you to sign in…')
    expect(leavePage).toHaveBeenCalledWith(
      '/bff/sign-in?returnUrl=%2F%3Ftier%3Dgold%23top',
    )
    await expect
      .element(screen.getByRole('heading', { name: 'B2C Starter' }))
      .not.toBeInTheDocument()
  })

  it('says it is loading until the BFF says who is signed in', async () => {
    stubApi(
      { 'GET /api/internal/me': () => me() },
      () => new Promise(() => undefined),
    )

    const { leavePage, screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Loading…')
    expect(leavePage).not.toHaveBeenCalled()
  })

  it('alerts the user, and tries again when asked, when the BFF fails', async () => {
    const fetch = stubApi({ 'GET /api/internal/me': () => me() }, badGateway)
    const { screen } = await renderRoute('/')
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        "We couldn't load this page. Please try again in a moment.",
      )

    fetch.mockRestore()
    stubApi({ 'GET /api/internal/me': () => me() })
    await screen.getByRole('button', { name: 'Try again' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'B2C Starter' }))
      .toBeVisible()
  })

  // `me` has loaded, from a session that has ended since, so the BFF is asked again.
  it('sends the browser to sign in once the session has ended', async () => {
    let signedIn = true
    stubApi({}, () =>
      signedIn ? Response.json(SIGNED_IN_USER) : unauthorized(),
    )
    const { leavePage, queryClient, screen } = await renderRoute('/account')
    await expect
      .element(screen.getByRole('heading', { name: 'Account settings' }))
      .toBeVisible()

    signedIn = false
    await queryClient.invalidateQueries()

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Taking you to sign in…')
    await vi.waitFor(() => {
      expect(leavePage).toHaveBeenCalledWith(
        '/bff/sign-in?returnUrl=%2Faccount',
      )
    })
  })

  it('has no accessibility violations while taking the browser to sign in', async () => {
    stubApi({ 'GET /api/internal/me': () => me() }, null)
    const { screen } = await renderRoute('/')
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Taking you to sign in…')

    await expectNoAccessibilityViolations(screen.container)
  })

  it('has no accessibility violations when the BFF fails', async () => {
    stubApi({ 'GET /api/internal/me': () => me() }, badGateway)
    const { screen } = await renderRoute('/')
    await expect.element(screen.getByRole('alert')).toBeVisible()

    await expectNoAccessibilityViolations(screen.container)
  })
})
