import { expect } from 'vitest'
import type { Locator } from 'vitest/browser'

/**
 * Expects each of `others` to sit on the line of `first`, after it, which a user sees as
 * one line: each one's middle is within the height of `first`, and it starts past its end.
 */
export function expectOnTheLineAfter(first: Locator, others: Locator[]) {
  const line = first.element().getBoundingClientRect()
  for (const other of others) {
    const box = other.element().getBoundingClientRect()
    const middle = box.top + box.height / 2
    expect(middle).toBeGreaterThanOrEqual(line.top)
    expect(middle).toBeLessThanOrEqual(line.bottom)
    expect(box.left).toBeGreaterThanOrEqual(line.right)
  }
}
