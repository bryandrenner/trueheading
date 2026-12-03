import axe from 'axe-core'
import { expect } from 'vitest'

/**
 * Fails on any accessibility violation that axe finds in the element, once every
 * transition has finished, such as a dialog's fading in, since axe would find the
 * contrast of its text too low while it's partly transparent.
 */
export async function expectNoAccessibilityViolations(
  element: Element,
): Promise<void> {
  await waitForTransitions()
  const { violations } = await axe.run(element)

  expect(violations.map(({ id, help }) => `${id}: ${help}`)).toEqual([])
}

// React Aria removes `data-entering` as a CSS transition starts, rather than as it ends,
// so that can't be waited for instead. An endless animation, such as a spinner's, is
// left out, since it never finishes.
async function waitForTransitions(): Promise<void> {
  await Promise.all(
    document
      .getAnimations()
      .filter(
        (animation) => animation.effect?.getTiming().iterations !== Infinity,
      )
      // One that's cancelled, such as when its element goes, rejects.
      .map((animation) => animation.finished.catch(() => undefined)),
  )
}
