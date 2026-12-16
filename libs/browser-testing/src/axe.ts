import type { Result } from 'axe-core'

// What a check with axe needs, whether Vitest runs it in the page, as `accessibility.ts`
// does, or Playwright runs it from outside, as the end-to-end tests do.

/**
 * Resolves once every transition in the page has finished, such as a dialog's fading in,
 * since axe would find the contrast of its text too low while it's partly transparent.
 * Playwright's `page.evaluate` sends it to the page alone, so it uses nothing else here.
 */
// React Aria removes `data-entering` as a CSS transition starts, rather than as it ends,
// so that can't be waited for instead. An endless animation, such as a spinner's, is
// left out, since it never finishes. Each animation's state is polled, rather than its
// `finished` promise awaited, since Chromium resolves that promise only as it renders a
// frame, which a busy machine can hold back for longer than a test's timeout, while the
// state follows the clock.
export async function waitForTransitions(): Promise<void> {
  const isRunning = (animation: Animation) =>
    animation.playState === 'running' &&
    animation.effect?.getTiming().iterations !== Infinity
  while (document.getAnimations().some(isRunning)) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

/** Each violation in a line, which names axe's rule, for a failed test to show. */
export function describeViolations(violations: readonly Result[]): string[] {
  return violations.map(({ id, help }) => `${id}: ${help}`)
}
