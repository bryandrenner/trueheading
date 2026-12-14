import axe from 'axe-core'
import { expect } from 'vitest'
import { describeViolations, waitForTransitions } from './axe.ts'

/**
 * Fails a component test on any accessibility violation that axe finds in the element,
 * once every transition has finished. It leaves nothing out.
 */
export async function expectNoAccessibilityViolations(
  element: Element,
): Promise<void> {
  await waitForTransitions()
  const { violations } = await axe.run(element)

  expect(describeViolations(violations)).toEqual([])
}
