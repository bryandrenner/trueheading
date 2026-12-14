/**
 * Reports each migration that has reached `main`, and that this checkout changes or
 * deletes, changing nothing. A database that applied it won't run it again, so the
 * change would reach only new databases.
 *
 * It compares the working tree with where it left `origin/main`, as last fetched. So
 * its result changes with what's pushed, outside the working tree, and it isn't cached.
 *
 * Usage, from the repository's root, through Nx:
 *
 *     nx check-migrations workspace
 */

import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { fine, type Finding, problem, runCheck } from './check-runner.ts'
import {
  CommandFailedError,
  hostTerminal,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: check-migrations [--quiet]

Reports each migration that has reached main, and that this checkout changes or
deletes, without changing anything.

  --quiet  print only what's wrong, if anything`

const AFTER_PROBLEMS = `See "Add a database migration", in docs/engineering/how-tos/local-development.md.`

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

const MAIN = 'refs/remotes/origin/main'

// EF Core starts a migration's file name with its timestamp, unlike the model
// snapshot's, which each new migration changes.
const MIGRATIONS = ':(glob)libs/*/Migrations/2*.cs'

/** Checks a checkout, and returns the process's exit code. */
export function main(
  args: readonly string[],
  root: string = REPOSITORY_ROOT,
  terminal: Terminal = hostTerminal,
): number {
  return runCheck(
    {
      usage: USAGE,
      findings: () => check(root, terminal),
      afterProblems: AFTER_PROBLEMS,
    },
    args,
    terminal,
  )
}

function* check(root: string, terminal: Terminal): Generator<Finding> {
  if (git(root, 'rev-parse', '--verify', '--quiet', MAIN) === undefined) {
    // Even with --quiet, since nothing was checked.
    terminal.out(
      "Skipped: there's no origin/main to compare the migrations with",
    )
    return
  }

  const base = git(root, 'merge-base', 'HEAD', MAIN)
  if (base === undefined) {
    yield problem(
      "This checkout shares no commit with origin/main, so its migrations can't be compared. If it's a shallow clone, run: git fetch --unshallow",
    )
    return
  }

  const changed = changedMigrations(root, base)
  for (const path of changed) {
    yield problem(
      `${path} has reached main, so it can't change. Restore it with \`git restore --source=${base.slice(0, 12)} ${path}\`, and add a migration that makes the change.`,
    )
  }
  if (changed.length === 0) {
    yield fine('No migration that has reached main is changed')
  }
}

// Without rename detection, so that a renamed migration counts as deleted.
function changedMigrations(root: string, base: string): readonly string[] {
  const args = [
    'diff',
    '--no-renames',
    '--diff-filter=MD',
    '--name-only',
    base,
    '--',
    MIGRATIONS,
  ]
  const listing = git(root, ...args)
  if (listing === undefined) {
    throw new CommandFailedError(['git', ...args])
  }
  return listing.split('\n').filter((path) => path !== '')
}

/** Returns what Git printed, or undefined if it failed. */
function git(root: string, ...args: readonly string[]): string | undefined {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' })
  return result.status === 0 ? result.stdout.trim() : undefined
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
