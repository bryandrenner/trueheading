/**
 * What the check scripts share: their arguments, their report, and their exit
 * codes. Each exits nonzero if it finds a problem.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 */

import { parseArgs } from 'node:util'
import { CommandFailedError, type Terminal } from './workstation.ts'

/** One result of a check, written for the contributor. */
export interface Finding {
  readonly message: string
  readonly isProblem: boolean
}

/** What makes one check script different from another. */
export interface Check {
  readonly usage: string
  findings(): Iterable<Finding>
  /** Printed once after any problems, when their messages don't name the fix. */
  readonly afterProblems?: string
}

export function fine(message: string): Finding {
  return { message, isProblem: false }
}

export function problem(message: string): Finding {
  return { message, isProblem: true }
}

/** Runs a check, and returns the process's exit code. */
export function runCheck(
  check: Check,
  args: readonly string[],
  terminal: Terminal,
): number {
  let options: { quiet: boolean; help: boolean }
  try {
    options = parseArguments(args)
  } catch (error) {
    terminal.err(`${errorMessage(error)}\n\n${check.usage}`)
    return 2
  }

  if (options.help) {
    terminal.out(check.usage)
    return 0
  }

  try {
    return report(check, options.quiet, terminal) ? 1 : 0
  } catch (error) {
    if (error instanceof CommandFailedError) {
      terminal.err(error.message)
      return 1
    }
    throw error
  }
}

function parseArguments(args: readonly string[]): {
  quiet: boolean
  help: boolean
} {
  const { values } = parseArgs({
    args: [...args],
    options: {
      quiet: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  })
  return { quiet: values.quiet, help: values.help }
}

/** Prints each finding as it arrives, and returns whether any was a problem. */
function report(check: Check, quiet: boolean, terminal: Terminal): boolean {
  let foundProblem = false
  for (const finding of check.findings()) {
    if (finding.isProblem) {
      foundProblem = true
      terminal.err(`Problem: ${finding.message}`)
    } else if (!quiet) {
      terminal.out(`==> ${finding.message}`)
    }
  }

  if (foundProblem && check.afterProblems !== undefined) {
    terminal.err(check.afterProblems)
  } else if (!foundProblem && !quiet) {
    terminal.out('==> No problems found')
  }
  return foundProblem
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
