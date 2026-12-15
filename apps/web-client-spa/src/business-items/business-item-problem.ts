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
    case 'restoreConflict':
      return intl.formatMessage(
        {
          id: 'businessItems.problem.restoreConflict',
          defaultMessage:
            '{taken, select, canonicalId {This business item’s canonical ID is taken} rank {This business item’s rank is taken} other {This business item’s canonical ID and rank are taken}}, so it can’t be restored as it was.',
        },
        { taken: takenByRestore(problem) },
      )
    default:
      return problemMessage(intl, problem)
  }
}

// Which of the item's values another item has, as the problem names them by field, or
// both, when it names both, or, unexpectedly, neither.
function takenByRestore(problem: Problem): 'canonicalId' | 'rank' | 'both' {
  const canonicalId = problem.errorCodes?.['canonicalId'] !== undefined
  const rank = problem.errorCodes?.['rank'] !== undefined
  return canonicalId === rank ? 'both' : canonicalId ? 'canonicalId' : 'rank'
}
