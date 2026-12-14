import type { IntlShape } from 'react-intl'
import { type Problem, problemMessage } from '../api/problem.ts'

/** What to tell the user about a problem with a BusinessItem that isn't any one field's. */
export function businessItemProblemMessage(
  intl: IntlShape,
  problem: Problem,
): string {
  switch (problem.code) {
    case 'preconditionFailed':
      return intl.formatMessage({
        id: 'businessItems.problem.preconditionFailed',
        defaultMessage:
          'This business item changed after you started editing it, and we couldn’t load the newer version, so your changes weren’t saved. Try saving again in a moment.',
      })
    case 'inTrash':
      return intl.formatMessage({
        id: 'businessItems.problem.inTrash',
        defaultMessage:
          'This business item is in the trash, so it can’t be changed. Restore it first.',
      })
    case 'notInTrash':
      return intl.formatMessage({
        id: 'businessItems.problem.notInTrash',
        defaultMessage: 'This business item isn’t in the trash anymore.',
      })
    default:
      return problemMessage(intl, problem)
  }
}
