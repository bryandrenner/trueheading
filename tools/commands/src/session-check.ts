/**
 * Reports whether the session is up for work that needs containers, changing
 * nothing. Unlike `machine-check`, which reads the container runtime's
 * configuration, this needs the runtime to answer. Exits nonzero if it finds a
 * problem.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 *
 * Usage, from anywhere in the repository:
 *
 *     nx session-check commands
 */

import { fine, type Finding, problem, runCheck } from './check-runner.ts'
import {
  HostWorkstation,
  hostTerminal,
  type Terminal,
  type Workstation,
} from './workstation.ts'

const USAGE = `Usage: session-check [--quiet]

Reports whether the session is up for work that needs containers, without changing anything.

  --quiet  print only what's wrong, if anything`

/** Checks the session, and returns the process's exit code. */
export function main(
  args: readonly string[],
  workstation: Pick<Workstation, 'succeeds'> = new HostWorkstation(),
  terminal: Terminal = hostTerminal,
): number {
  return runCheck(
    { usage: USAGE, findings: () => check(workstation) },
    args,
    terminal,
  )
}

/** Yields what it finds about each thing that a session needs up. */
export function* check(
  workstation: Pick<Workstation, 'succeeds'>,
): Generator<Finding> {
  yield checkContainerRuntime(workstation)
}

// `podman info` has to reach the runtime, so it fails while a Podman machine is
// stopped. So does `docker info`, through a `podman` symlink. A missing runtime
// fails it too, and `mise session-up` starts by reporting that.
function checkContainerRuntime(
  workstation: Pick<Workstation, 'succeeds'>,
): Finding {
  return workstation.succeeds('podman', 'info')
    ? fine('The container runtime is running')
    : problem(
        "The container runtime isn't running. Start it with: mise session-up",
      )
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
