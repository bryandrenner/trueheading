import { expectNoAccessibilityViolations } from '@bryandrenner/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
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

  // The second is quoted, so TanStack Router reads it as text, rather than a boolean.
  it.each(['/signed-out?signInFailed=true', '/signed-out?signInFailed="true"'])(
    'says when signing in failed, at %s',
    async (path) => {
      stubApi()

      const { screen } = await renderRoute(path)

      await expect
        .element(
          screen.getByRole('heading', { name: 'We couldn’t sign you in' }),
        )
        .toBeVisible()
      await expect.element(screen.getByText('Please try again.')).toBeVisible()
    },
  )

  it.each(['/signed-out?signInFailed=false', '/signed-out?signInFailed=1'])(
    'says only that the browser is signed out at %s',
    async (path) => {
      stubApi()

      const { screen } = await renderRoute(path)

      await expect
        .element(screen.getByRole('heading', { name: 'You’re signed out' }))
        .toBeVisible()
    },
  )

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
