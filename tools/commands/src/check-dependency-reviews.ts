/**
 * Reports each dependency exception that's due for review, changing nothing: an
 * npm override or NuGet transitive pin whose `reviewBy` date, in
 * dependency-overrides.toml, has arrived, or a vulnerability whose
 * `ignoreUntil` date, in osv-scanner.toml, has. check-dependency-exceptions.ts
 * checks that each is recorded.
 *
 * Its result changes with the date, outside the working tree, so it isn't
 * cached, and only `CI=true mise verify` runs it, beside the vulnerability
 * scans, which change with the date too. So a due review fails CI, and the
 * pre-push run, but never plain `mise verify`, nor an older commit's, as `git
 * bisect` checks it out.
 *
 * Usage, from the repository's root, through Nx:
 *
 *     nx check-dependency-reviews workspace
 */

import {
  CheckoutFiles,
  checkRepository,
  type DependencyExceptions,
  REPOSITORY_ROOT,
  type RepositoryFiles,
} from './check-dependency-exceptions.ts'
import { fine, type Finding, problem, runCheck } from './check-runner.ts'
import { hostTerminal, type Terminal } from './workstation.ts'

const USAGE = `Usage: check-dependency-reviews [--quiet]

Reports each npm override, NuGet transitive pin, and ignored vulnerability whose
review date has arrived, without changing anything.

  --quiet  print only what's wrong, if anything`

const AFTER_PROBLEMS = `See "Review an override, a pin, or an ignored vulnerability", in docs/engineering/how-tos/dependencies.md.`

/** Checks the repository, and returns the process's exit code. */
export function main(
  args: readonly string[],
  files: RepositoryFiles = new CheckoutFiles(REPOSITORY_ROOT),
  today: string = localDate(new Date()),
  terminal: Terminal = hostTerminal,
): number {
  return runCheck(
    {
      usage: USAGE,
      findings: () =>
        checkRepository(files, (exceptions) => check(exceptions, today)),
      afterProblems: AFTER_PROBLEMS,
    },
    args,
    terminal,
  )
}

/**
 * Yields a problem for each exception whose review date is today or earlier.
 * It skips one without a date, which check-dependency-exceptions.ts reports.
 */
export function* check(
  exceptions: DependencyExceptions,
  today: string,
): Generator<Finding> {
  let problems = 0
  for (const entry of exceptions.recorded) {
    const date = entry.reviewBy
    if (date === undefined || date > today) {
      continue
    }
    problems++
    const removeOnce =
      entry.removeOnce === undefined
        ? ''
        : ` Remove it once this holds: ${entry.removeOnce}`
    yield problem(
      `${entry.label}, in ${entry.file}, was due for review on ${date}.${removeOnce} Otherwise, check again, and set ${entry.dateField} to a later date.`,
    )
  }

  if (problems === 0) {
    yield fine(summary(exceptions))
  }
}

/** Today's date where the contributor is, as `YYYY-MM-DD`. */
export function localDate(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${String(now.getFullYear())}-${month}-${day}`
}

function summary(exceptions: DependencyExceptions): string {
  const [next] = exceptions.recorded
    .flatMap((entry) => entry.reviewBy ?? [])
    .sort()
  const due = next === undefined ? '' : `, the next on ${next}`
  return `None of the ${String(exceptions.recorded.length)} dependency exceptions is due for review${due}`
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
