import { expectNoAccessibilityViolations } from '@bryandrenner/browser-testing/accessibility'
import { describe, expect, it } from 'vitest'
import { renderRoute } from './support/render-route.tsx'

describe('the signed-in page', () => {
  it('says that the browser is signed in', async () => {
    const { screen } = await renderRoute('/signed-in')

    await expect
      .element(screen.getByRole('heading', { name: 'You’re signed in' }))
      .toBeVisible()
  })

  it('has no accessibility violations', async () => {
    const { screen } = await renderRoute('/signed-in')

    await expectNoAccessibilityViolations(screen.container)
  })
})
