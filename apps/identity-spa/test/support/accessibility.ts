import axe from 'axe-core'
import { expect } from 'vitest'

/** Fails on any accessibility violation that axe finds in the element. */
export async function expectNoAccessibilityViolations(
  element: Element,
): Promise<void> {
  const { violations } = await axe.run(element)

  expect(violations.map(({ id, help }) => `${id}: ${help}`)).toEqual([])
}
