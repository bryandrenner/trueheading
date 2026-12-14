/**
 * Runs a script's `main` with a terminal that records what it prints, for the tests.
 */

import type { Terminal } from '../workstation.ts'

/** What a script did, as its caller would see it. */
export interface ScriptRun {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

export function runRecorded(main: (terminal: Terminal) => number): ScriptRun {
  const out: string[] = []
  const err: string[] = []
  const exitCode = main({
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  })
  return { exitCode, stdout: out.join('\n'), stderr: err.join('\n') }
}
