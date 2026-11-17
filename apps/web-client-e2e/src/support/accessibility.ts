import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

// React Aria announces a change, such as a button's pending state ending, by adding an
// element to its visually hidden live region for 7 seconds. One that reads a button's
// label is an `img` labelled by the button, so once the page replaces that button, the
// element names nothing, and axe reports it, though it has already been announced.
const ANNOUNCED_LABELS = '[data-live-announcer] [role="img"]'

/** Fails on any accessibility violation that axe finds in the page as it is now. */
export async function expectNoAccessibilityViolations(
  page: Page,
): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .exclude(ANNOUNCED_LABELS)
    .analyze()

  expect(
    violations.map(({ id, help }) => `${id}: ${help}`),
    `accessibility violations at ${page.url()}`,
  ).toEqual([])
}
