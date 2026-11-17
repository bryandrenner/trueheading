import { afterEach, describe, expect, it, vi } from 'vitest'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import { renderRoute } from './support/render-route.tsx'
import { badGateway, greetingAt, stubApi } from './support/stub-api.ts'

const greeting = () => greetingAt(new Date())

describe('a route that needs sign-in', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('sends a signed-out browser to sign in, then back to the same route', async () => {
    stubApi(greeting, null)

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
    stubApi(greeting, () => new Promise(() => undefined))

    const { leavePage, screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Loading…')
    expect(leavePage).not.toHaveBeenCalled()
  })

  it('alerts the user, and tries again when asked, when the BFF fails', async () => {
    const fetch = stubApi(greeting, badGateway)
    const { screen } = await renderRoute('/')
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        "We couldn't check who's signed in. Please try again in a moment.",
      )

    fetch.mockRestore()
    stubApi(greeting)
    await screen.getByRole('button', { name: 'Try again' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'B2C Starter' }))
      .toBeVisible()
  })

  it('has no accessibility violations while taking the browser to sign in', async () => {
    stubApi(greeting, null)
    const { screen } = await renderRoute('/')
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Taking you to sign in…')

    await expectNoAccessibilityViolations(screen.container)
  })

  it('has no accessibility violations when the BFF fails', async () => {
    stubApi(greeting, badGateway)
    const { screen } = await renderRoute('/')
    await expect.element(screen.getByRole('alert')).toBeVisible()

    await expectNoAccessibilityViolations(screen.container)
  })
})
