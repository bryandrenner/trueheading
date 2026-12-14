import AxeBuilder from '@axe-core/playwright'
import {
  describeViolations,
  waitForTransitions,
} from '@bryandrenner/browser-testing/axe'
import { expect, type Page } from '@playwright/test'

// React Aria announces a change, such as a button's pending state ending, by adding an
// element to its visually hidden live region for 7 seconds. One that reads a button's
// label is an `img` labelled by the button, so once the page replaces that button, the
// element names nothing, and axe reports it, though it has already been announced. The
// live region is outside what the component tests check, so they needn't leave it out.
const ANNOUNCED_LABELS = '[data-live-announcer] [role="img"]'

/**
 * Fails on any accessibility violation that axe finds in the page as it is now, once
 * every transition has finished.
 */
export async function expectNoAccessibilityViolations(
  page: Page,
): Promise<void> {
  await page.evaluate(waitForTransitions)
  const { violations } = await new AxeBuilder({ page })
    .exclude(ANNOUNCED_LABELS)
    .analyze()

  expect(
    describeViolations(violations),
    `accessibility violations at ${page.url()}`,
  ).toEqual([])
}
