import { expectNoAccessibilityViolations } from '@bryandrenner/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderRoute } from './support/render-route.tsx'
import { problem, signedIn, stubSignInApi } from './support/stub-sign-in-api.ts'

// As the sign-in email links to it, with the token in the fragment.
const LINK_PATH = '/sign-in/link#the-token'

describe('the sign-in link’s page', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  // So that an email scanner that opens the link first doesn't use it up.
  it('asks its owner to confirm, without using the link', async () => {
    const calls = stubSignInApi({
      '/api/sign-in/link/email': () =>
        Response.json({ email: 'ada@example.test' }),
    })

    const { screen } = await renderRoute(LINK_PATH)

    await expect
      .element(
        screen.getByRole('button', { name: 'Sign in as ada@example.test' }),
      )
      .toBeVisible()
    expect(calls).toEqual([
      { path: '/api/sign-in/link/email', body: { token: 'the-token' } },
    ])
  })

  it('has no accessibility violations', async () => {
    stubSignInApi({
      '/api/sign-in/link/email': () =>
        Response.json({ email: 'ada@example.test' }),
    })
    const { screen } = await renderRoute(LINK_PATH)

    await expectNoAccessibilityViolations(screen.container)
  })

  it('signs in once confirmed, then goes where it was asked to return to', async () => {
    const calls = stubSignInApi({
      '/api/sign-in/link/email': () =>
        Response.json({ email: 'ada@example.test' }),
      '/api/sign-in/link': () => signedIn('/signed-in'),
    })
    const { leavePage, screen } = await renderRoute(LINK_PATH)

    await screen
      .getByRole('button', { name: 'Sign in as ada@example.test' })
      .click()

    await vi.waitFor(() => {
      expect(leavePage).toHaveBeenCalledWith('/signed-in')
    })
    expect(calls.at(-1)).toEqual({
      path: '/api/sign-in/link',
      body: { token: 'the-token' },
    })
  })

  it('says why, if the link stops working before it’s confirmed', async () => {
    stubSignInApi({
      '/api/sign-in/link/email': () =>
        Response.json({ email: 'ada@example.test' }),
      '/api/sign-in/link': () => problem(400, 'signInExpired'),
    })
    const { leavePage, screen } = await renderRoute(LINK_PATH)

    await screen
      .getByRole('button', { name: 'Sign in as ada@example.test' })
      .click()

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'This link or code has expired, been used, or been replaced by a newer email. Ask for a new email.',
      )
    expect(leavePage).not.toHaveBeenCalled()
  })

  it('says that an expired link doesn’t work, and how to get a new one', async () => {
    stubSignInApi({
      '/api/sign-in/link/email': () => problem(400, 'signInExpired'),
    })
    const { router, screen } = await renderRoute(LINK_PATH)

    await expect
      .element(screen.getByRole('heading', { name: 'This link doesn’t work' }))
      .toBeVisible()
    await screen.getByRole('link', { name: 'Ask for a new email' }).click()
    await expect
      .element(screen.getByRole('heading', { name: 'Sign in to B2C Starter' }))
      .toBeVisible()
    expect(router.state.location.pathname).toBe('/sign-in')
  })

  it('has no accessibility violations when the link has expired', async () => {
    stubSignInApi({
      '/api/sign-in/link/email': () => problem(400, 'signInExpired'),
    })
    const { screen } = await renderRoute(LINK_PATH)

    await expect
      .element(screen.getByRole('heading', { name: 'This link doesn’t work' }))
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
  })

  it('says that a link without its token doesn’t work, without asking', async () => {
    const calls = stubSignInApi({})

    const { screen } = await renderRoute('/sign-in/link')

    await expect
      .element(screen.getByRole('heading', { name: 'This link doesn’t work' }))
      .toBeVisible()
    expect(calls).toEqual([])
  })
})
