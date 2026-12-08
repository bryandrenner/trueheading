/**
 * Reports whether this checkout is wired up with the workstation for local work,
 * changing nothing: that the workstation trusts the HTTPS development
 * certificate. Each problem names its fix. Exits nonzero if it finds a problem.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 *
 * Usage, from anywhere in the repository:
 *
 *     mise check-host
 *     nx check-host commands
 */

import { fine, type Finding, problem, runCheck } from './check-runner.ts'
import {
  HostWorkstation,
  hostTerminal,
  MACOS,
  type Terminal,
  type Workstation,
} from './workstation.ts'

const USAGE = `Usage: check-host [--quiet]

Reports whether this checkout is wired up for local work, without changing anything.

  --quiet  print only what's wrong, if anything`

const PREP_HOST = 'mise prep-host'

/** Checks this checkout, and returns the process's exit code. */
export function main(
  args: readonly string[],
  workstation: Pick<
    Workstation,
    'operatingSystem' | 'succeeds'
  > = new HostWorkstation(),
  terminal: Terminal = hostTerminal,
): number {
  return runCheck(
    { usage: USAGE, findings: () => check(workstation) },
    args,
    terminal,
  )
}

/** Yields what it finds about each thing that a checkout needs wired. */
export function* check(
  workstation: Pick<Workstation, 'operatingSystem' | 'succeeds'>,
): Generator<Finding> {
  yield checkCertificate(workstation)
}

// Off macOS, an untrusted certificate isn't a problem, as with `mise prep-host`,
// which only warns. Everything still runs, the browser warns about the dashboard,
// and trust varies by Linux distribution, so that fix may be unable to help. CI
// doesn't trust it either.
function checkCertificate(
  workstation: Pick<Workstation, 'operatingSystem' | 'succeeds'>,
): Finding {
  if (
    workstation.succeeds('dotnet', 'dev-certs', 'https', '--check', '--trust')
  ) {
    return fine('The HTTPS development certificate is trusted')
  }
  return workstation.operatingSystem() === MACOS
    ? problem(
        `The HTTPS development certificate isn't trusted. Trust it with: ${PREP_HOST}`,
      )
    : fine(
        "The HTTPS development certificate isn't trusted, so the browser warns about the Aspire dashboard",
      )
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
