import { expect } from 'vitest'
import type { Locator } from 'vitest/browser'

/**
 * Expects each of `actions` to sit on the heading's line, after it, which a user sees as
 * one line: each one's middle is within the heading's height, and it starts past the
 * heading's end.
 */
export function expectOnTheLineAfter(heading: Locator, actions: Locator[]) {
  const line = heading.element().getBoundingClientRect()
  for (const action of actions) {
    const box = action.element().getBoundingClientRect()
    const middle = box.top + box.height / 2
    expect(middle).toBeGreaterThanOrEqual(line.top)
    expect(middle).toBeLessThanOrEqual(line.bottom)
    expect(box.left).toBeGreaterThanOrEqual(line.right)
  }
}
