import { useIntl } from 'react-intl'
import { problemMessage } from './problem-message.ts'
import type { Problem } from './sign-in-api.ts'

/**
 * Tells the visitor about a problem that isn't any one field's, as an alert, which
 * assistive technology announces as it appears. It renders nothing without one.
 */
export function ProblemAlert({ problem }: { problem: Problem | undefined }) {
  const intl = useIntl()

  return problem === undefined ? null : (
    <p role="alert" className="text-sm text-destructive">
      {problemMessage(intl, problem)}
    </p>
  )
}
