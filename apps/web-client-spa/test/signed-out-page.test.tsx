import { afterEach, describe, expect, it, vi } from 'vitest'
import { expectNoAccessibilityViolations } from './support/accessibility.ts'
import { renderRoute } from './support/render-route.tsx'
import { stubApi } from './support/stub-api.ts'

describe('the signed-out page', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('says that the browser is signed out, without asking the BFF who is', async () => {
    const fetch = stubApi()

    const { screen } = await renderRoute('/signed-out')

    await expect
      .element(screen.getByRole('heading', { name: 'You’re signed out' }))
      .toBeVisible()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('signs in again, landing on the landing view', async () => {
    stubApi()
    const { leavePage, screen } = await renderRoute('/signed-out')

    await screen.getByRole('button', { name: 'Sign in' }).click()

    expect(leavePage).toHaveBeenCalledWith('/bff/sign-in?returnUrl=%2F')
  })

  it('says when signing in failed', async () => {
    stubApi()

    const { screen } = await renderRoute('/signed-out?signInFailed=true')

    await expect
      .element(screen.getByRole('heading', { name: 'We couldn’t sign you in' }))
      .toBeVisible()
    await expect.element(screen.getByText('Please try again.')).toBeVisible()
  })

  it('has no accessibility violations', async () => {
    stubApi()
    const { screen } = await renderRoute('/signed-out')

    await expectNoAccessibilityViolations(screen.container)
  })

  it('has no accessibility violations when signing in failed', async () => {
    stubApi()
    const { screen } = await renderRoute('/signed-out?signInFailed=true')

    await expectNoAccessibilityViolations(screen.container)
  })
})
