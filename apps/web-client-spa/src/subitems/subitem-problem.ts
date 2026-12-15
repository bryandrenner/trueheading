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
    case 'inTrash':
      return intl.formatMessage({
        id: 'subitems.problem.inTrash',
        defaultMessage:
          'This subitem is in the trash, so it can’t be changed. Restore it first.',
      })
    case 'businessItemInTrash':
      return intl.formatMessage({
        id: 'subitems.problem.businessItemInTrash',
        defaultMessage:
          'The business item is in the trash, so its subitems can’t be added or changed. Restore it first.',
      })
    case 'notInTrash':
      return intl.formatMessage({
        id: 'subitems.problem.notInTrash',
        defaultMessage: 'This subitem isn’t in the trash anymore.',
      })
    case 'restoreConflict':
      return intl.formatMessage(
        {
          id: 'subitems.problem.restoreConflict',
          defaultMessage:
            '{taken, select, canonicalId {Another subitem of this business item has this one’s canonical ID} month {Another subitem of this business item has this one’s month} other {Another subitem of this business item has this one’s canonical ID and month}}, so it can’t be restored as it was.',
        },
        { taken: takenByRestore(problem) },
      )
    default:
      return problemMessage(intl, problem)
  }
}

// Which of the subitem's values another subitem has, as the problem names them by field,
// or both, when it names both, or, unexpectedly, neither.
function takenByRestore(problem: Problem): 'canonicalId' | 'month' | 'both' {
  const canonicalId = problem.errorCodes?.['canonicalId'] !== undefined
  const month = problem.errorCodes?.['month'] !== undefined
  return canonicalId === month ? 'both' : canonicalId ? 'canonicalId' : 'month'
}
