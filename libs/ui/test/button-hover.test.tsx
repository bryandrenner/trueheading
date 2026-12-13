import { composeStory } from '@storybook/react-vite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { type Locator, page } from 'vitest/browser'
import alertDialogMeta, {
  Open as OpenDialog,
} from '../src/components/alert-dialog.stories.tsx'
import buttonMeta, {
  Default,
  Destructive,
  Ghost,
  Link,
  Outline,
  Secondary,
} from '../src/components/button.stories.tsx'

// The stories check each variant's contrast at rest. Its colours under the pointer need a
// real pointer, which a story's `userEvent` only simulates. Each story's accessibility
// check runs after its `play`, so these put the pointer there in it.
describe.each(['light', 'dark'])('in the %s scheme', (scheme) => {
  beforeEach(() => {
    document.documentElement.classList.toggle('dark', scheme === 'dark')
  })

  afterEach(async () => {
    document.documentElement.classList.remove('dark')
    await page.elementLocator(document.body).unhover()
  })

  it.each(
    Object.entries({
      Default,
      Outline,
      Secondary,
      Ghost,
      Destructive,
      Link,
    }),
  )('%s is accessible under the pointer', async (_name, story) => {
    const play = () => hover(page.getByRole('button'))

    await composeStory({ ...story, play }, buttonMeta).run()
  })

  // A dialog's background differs from the page's, in the dark scheme most of all.
  it('Destructive is accessible under the pointer in a dialog', async () => {
    const play = async () => {
      await page.getByRole('button', { name: 'Leave' }).click()
      await hover(
        page.getByRole('alertdialog').getByRole('button', { name: 'Leave' }),
      )
    }

    await composeStory({ ...OpenDialog, play }, alertDialogMeta).run()
  })
})

async function hover(button: Locator): Promise<void> {
  await button.hover()
  expect(button.element().matches(':hover')).toBe(true)
  // Its colours change through a transition, and a dialog fades in.
  await Promise.all(
    document.getAnimations().map((animation) => animation.finished),
  )
}
