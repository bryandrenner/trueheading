/**
 * Reports whether the dependencies are installed, changing nothing, so that a
 * command that needs them fails fast, naming the fix, rather than partway, with
 * "command not found". It only looks for what installing leaves behind, rather
 * than whether that matches the lockfiles, as `mise check-lockfiles` does, so it
 * stays quick enough to run before every task. Exits nonzero if it finds a
 * problem.
 *
 * It checks npm's packages, which hold Nx, and what the other commands run. .NET
 * restores its own packages, in each build, and in `dotnet list package`.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 *
 * Usage, from anywhere in the repository:
 *
 *     mise check-deps
 */

import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { fine, type Finding, problem, runCheck } from './check-runner.ts'
import { hostTerminal, type Terminal } from './workstation.ts'

const USAGE = `Usage: check-deps [--quiet]

Reports whether the dependencies are installed, without changing anything.

  --quiet  print only what's wrong, if anything`

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

// npm writes it last, once every package is in place, so a partial install
// lacks it.
const NPM_INSTALLED = 'node_modules/.package-lock.json'

/** Whether a file exists, by its path from the repository's root. */
export type Exists = (path: string) => boolean

/** Checks the dependencies, and returns the process's exit code. */
export function main(
  args: readonly string[],
  exists: Exists = (path) => existsSync(`${REPOSITORY_ROOT}${path}`),
  terminal: Terminal = hostTerminal,
): number {
  return runCheck(
    { usage: USAGE, findings: () => check(exists) },
    args,
    terminal,
  )
}

/** Yields what it finds about each kind of dependency. */
export function* check(exists: Exists): Generator<Finding> {
  yield exists(NPM_INSTALLED)
    ? fine("npm's packages are installed")
    : problem(
        "npm's packages aren't installed. Install them with: mise prep-deps",
      )
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
