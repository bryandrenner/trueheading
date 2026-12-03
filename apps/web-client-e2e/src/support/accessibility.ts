import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

// React Aria announces a change, such as a button's pending state ending, by adding an
// element to its visually hidden live region for 7 seconds. One that reads a button's
// label is an `img` labelled by the button, so once the page replaces that button, the
// element names nothing, and axe reports it, though it has already been announced.
const ANNOUNCED_LABELS = '[data-live-announcer] [role="img"]'

/**
 * Fails on any accessibility violation that axe finds in the page as it is now, once
 * every transition has finished, such as a dialog's fading in, since axe would find the
 * contrast of its text too low while it's partly transparent.
 */
export async function expectNoAccessibilityViolations(
  page: Page,
): Promise<void> {
  await waitForTransitions(page)
  const { violations } = await new AxeBuilder({ page })
    .exclude(ANNOUNCED_LABELS)
    .analyze()

  expect(
    violations.map(({ id, help }) => `${id}: ${help}`),
    `accessibility violations at ${page.url()}`,
  ).toEqual([])
}

// React Aria removes `data-entering` as a CSS transition starts, rather than as it ends,
// so that can't be waited for instead. An endless animation, such as a spinner's, is
// left out, since it never finishes.
async function waitForTransitions(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter(
          (animation) => animation.effect?.getTiming().iterations !== Infinity,
        )
        // One that's cancelled, such as when its element goes, rejects.
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  )
}
