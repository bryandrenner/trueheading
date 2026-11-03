/**
 * Reports whether this checkout is wired up for local work, changing nothing.
 * Each problem names its fix. Exits nonzero if it finds a problem.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 *
 * Usage, from anywhere in the repository:
 *
 *     nx repo-check commands
 */

import { fine, type Finding, problem, runCheck } from './check-runner.ts'
import {
  type LocalConfig,
  OVERRIDES_PATH,
  readLocalConfig,
} from './local-config.ts'
import {
  HostWorkstation,
  hostTerminal,
  MACOS,
  type Terminal,
  type Workstation,
} from './workstation.ts'

const USAGE = `Usage: repo-check [--quiet]

Reports whether this checkout is wired up for local work, without changing anything.

  --quiet  print only what's wrong, if anything`

const WIRE = 'just repo-wire'

/** Checks this checkout, and returns the process's exit code. */
export function main(
  args: readonly string[],
  workstation: Pick<
    Workstation,
    'operatingSystem' | 'succeeds'
  > = new HostWorkstation(),
  loadLocalConfig: () => LocalConfig = readLocalConfig,
  terminal: Terminal = hostTerminal,
): number {
  return runCheck(
    { usage: USAGE, findings: () => check(workstation, loadLocalConfig()) },
    args,
    terminal,
  )
}

/** Yields what it finds about each thing that a checkout needs wired. */
export function* check(
  workstation: Pick<Workstation, 'operatingSystem' | 'succeeds'>,
  localConfig: LocalConfig,
): Generator<Finding> {
  yield checkCertificate(workstation)
  yield* checkLocalConfig(localConfig)
}

// Off macOS, an untrusted certificate isn't a problem, as with `just repo-wire`,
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
        `The HTTPS development certificate isn't trusted. Trust it with: ${WIRE}`,
      )
    : fine(
        "The HTTPS development certificate isn't trusted, so the browser warns about the Aspire dashboard",
      )
}

function* checkLocalConfig(localConfig: LocalConfig): Generator<Finding> {
  switch (localConfig.status) {
    case 'valid':
      yield fine('The local configuration is valid')
      return
    case 'missing':
      yield problem(`${OVERRIDES_PATH} doesn't exist. Create it with: ${WIRE}`)
      return
    case 'invalid':
      // `just repo-wire` never changes an existing file, so it can't fix this
      // until the contributor has moved the file out of its way.
      for (const issue of localConfig.issues) {
        yield problem(
          `The local configuration is invalid: ${issue}. Correct ${OVERRIDES_PATH}, or delete it and run: ${WIRE}`,
        )
      }
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
