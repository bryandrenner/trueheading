import type { IntlShape } from 'react-intl'
import { type Problem, problemMessage } from '../api/problem.ts'

/** What to tell the user about a problem with a subitem that isn't any one field's. */
export function subitemProblemMessage(
  intl: IntlShape,
  problem: Problem,
): string {
  switch (problem.code) {
    case 'preconditionFailed':
      return intl.formatMessage({
        id: 'subitems.problem.preconditionFailed',
        defaultMessage:
          'This subitem changed after you started editing it, and we couldn’t load the newer version, so your changes weren’t saved. Try saving again in a moment.',
      })
    default:
      return problemMessage(intl, problem)
  }
}
