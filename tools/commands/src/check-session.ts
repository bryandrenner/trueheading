/**
 * Reports whether the session is up for work that needs containers, changing
 * nothing: that the container runtime is running. It checks Podman's setup first,
 * as check-workstation.ts does, so that a missing Podman, or Podman machine, gets
 * its own fix, rather than "start the runtime". Exits nonzero if it finds a
 * problem.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 *
 * Usage, from anywhere in the repository:
 *
 *     mise check-session
 *     nx check-session commands
 */

import { fine, type Finding, problem, runCheck } from './check-runner.ts'
import { checkPodman, type PodmanWorkstation } from './check-workstation.ts'
import { HostWorkstation, hostTerminal, type Terminal } from './workstation.ts'

const USAGE = `Usage: check-session [--quiet]

Reports whether the session is up for work that needs containers, without
changing anything.

  --quiet  print only what's wrong, if anything`

/** Checks the session, and returns the process's exit code. */
export function main(
  args: readonly string[],
  workstation: PodmanWorkstation = new HostWorkstation(),
  terminal: Terminal = hostTerminal,
): number {
  return runCheck(
    { usage: USAGE, findings: () => check(workstation) },
    args,
    terminal,
  )
}

/** Yields what it finds about each thing that a session needs up. */
export function* check(workstation: PodmanWorkstation): Generator<Finding> {
  // Without Podman, or its machine, the runtime can't be running, and starting it
  // can't help.
  if (yield* checkPodman(workstation)) {
    yield checkContainerRuntime(workstation)
  }
}

// `podman info` has to reach the runtime, so it fails while a Podman machine is
// stopped. So does `docker info`, through a `podman` symlink.
function checkContainerRuntime(workstation: PodmanWorkstation): Finding {
  return workstation.succeeds('podman', 'info')
    ? fine('The container runtime is running')
    : problem(
        "The container runtime isn't running. Start it with: mise prep-session",
      )
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
