/**
 * Seeds or drops the local databases, which the AppHost runs under `mise start`.
 *
 * `seed` runs the DB seeder again, in the AppHost that `mise start` runs, through the
 * Aspire CLI, and waits until it exits. `drop` deletes PostgreSQL's volume, once
 * `mise start` has stopped, so that the next start creates, migrates, and seeds the
 * databases from scratch.
 *
 * Usage, from anywhere in the repository:
 *
 *     mise seed-db
 *     mise drop-db
 */

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { hostTerminal, type Terminal } from './workstation.ts'

const USAGE = `Usage: local-database <seed|drop>

seed  Runs the DB seeder again, in the AppHost that \`mise start\` runs.
drop  Deletes the local databases' volume, once \`mise start\` has stopped.`

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

const APP_HOST_PROJECT = 'apps/app-host/B2cStarter.AppHost.csproj'

/** The AppHost's name for the DB seeder. */
export const SEEDER = 'db-seeder'

/** The volume that holds PostgreSQL's data, which the AppHost names. */
export const VOLUME = 'b2c-starter-postgres-data'

// What to do after dropping the databases. Starting the AppHost creates them.
const RECREATE = 'To create, migrate, and seed them again, run: mise start'

// Long enough for the DB seeder to build and run, which takes seconds.
const SEED_TIMEOUT_MS = 120_000

/** What a command printed, and its exit code. */
export interface CommandResult {
  status: number
  stdout: string
  stderr: string
}

/** What this runs on the host, which tests can replace. */
export interface LocalDatabaseHost {
  /** Runs the Aspire CLI against the repository's AppHost, without prompting. */
  aspire(args: readonly string[]): CommandResult
  /** Runs Podman, or Docker through the `podman` that stands in for it. */
  podman(args: readonly string[]): CommandResult
  now(): number
}

/** Seeds or drops the local databases, and returns the process's exit code. */
export function main(
  args: readonly string[],
  host: LocalDatabaseHost = hostOfThisProcess(),
  terminal: Terminal = hostTerminal,
): number {
  switch (args[0]) {
    case 'seed':
      return seed(host, terminal)
    case 'drop':
      return drop(host, terminal)
    case '--help':
      terminal.out(USAGE)
      return 0
    default:
      terminal.err(USAGE)
      return 2
  }
}

/** The DB seeder's state, as the AppHost last reported it. */
interface SeederState {
  state: string
  startTimestamp: string | undefined
  exitCode: number | undefined
}

// `start` returns as soon as the seeder starts, and its earlier run's state may still
// show for a moment, so this waits for a run that started after it asked.
function seed(host: LocalDatabaseHost, terminal: Terminal): number {
  const before = describeSeeder(host)
  if (before === undefined) {
    terminal.err(
      'The AppHost isn’t running, so there’s no database to seed. Start it with `mise start`, which seeds it too.',
    )
    return 1
  }

  terminal.out('==> Running the DB seeder')
  const started = host.aspire(['resource', SEEDER, 'start'])
  if (started.status !== 0) {
    terminal.err(
      `The DB seeder didn’t start:\n${started.stderr}${started.stdout}`,
    )
    return 1
  }

  const deadline = host.now() + SEED_TIMEOUT_MS
  while (host.now() < deadline) {
    host.aspire([
      'wait',
      SEEDER,
      '--status',
      'down',
      '--timeout',
      String(SEED_TIMEOUT_MS / 1000),
    ])
    const after = describeSeeder(host)
    if (
      after?.startTimestamp !== undefined &&
      after.startTimestamp !== before.startTimestamp &&
      after.exitCode !== undefined
    ) {
      if (after.exitCode === 0) {
        terminal.out('==> Seeded the local databases')
        return 0
      }
      terminal.err(
        `The DB seeder failed, with exit code ${String(after.exitCode)}. The Aspire dashboard shows its output, under db-seeder.`,
      )
      return 1
    }
  }

  terminal.err(
    `The DB seeder didn’t finish within ${String(SEED_TIMEOUT_MS / 1000)} seconds. The Aspire dashboard shows its output, under db-seeder.`,
  )
  return 1
}

// Undefined when no AppHost answers.
function describeSeeder(host: LocalDatabaseHost): SeederState | undefined {
  const described = host.aspire(['describe', SEEDER, '--format', 'Json'])
  if (described.status !== 0) {
    return undefined
  }
  try {
    const { resources } = JSON.parse(described.stdout) as {
      resources?: {
        state?: string
        startTimestamp?: string
        exitCode?: number | null
      }[]
    }
    const seeder = resources?.[0]
    if (seeder === undefined) {
      return undefined
    }
    return {
      state: seeder.state ?? '',
      startTimestamp: seeder.startTimestamp ?? undefined,
      exitCode: seeder.exitCode ?? undefined,
    }
  } catch {
    return undefined
  }
}

function drop(host: LocalDatabaseHost, terminal: Terminal): number {
  const using = host.podman([
    'ps',
    '--all',
    '--quiet',
    '--filter',
    `volume=${VOLUME}`,
  ])
  if (using.status !== 0) {
    terminal.err(
      `Podman couldn’t list the containers:\n${using.stderr}Run \`mise prep-session\`, then try again.`,
    )
    return 1
  }
  if (using.stdout.trim() !== '') {
    terminal.err(
      'The local databases are in use. Stop `mise start`, with Ctrl+C, then run this again.',
    )
    return 1
  }

  if (host.podman(['volume', 'inspect', VOLUME]).status !== 0) {
    terminal.out(`==> The local databases are already gone. ${RECREATE}`)
    return 0
  }
  const removed = host.podman(['volume', 'rm', VOLUME])
  if (removed.status !== 0) {
    terminal.err(`The local databases couldn’t be deleted:\n${removed.stderr}`)
    return 1
  }
  terminal.out(`==> Deleted the local databases. ${RECREATE}`)
  return 0
}

/** The Aspire CLI that matches the AppHost's SDK, and Podman, on this host. */
export function hostOfThisProcess(): LocalDatabaseHost {
  return {
    aspire: (args) =>
      capture('dotnet', [
        'dnx',
        `Aspire.Cli@${aspireVersion()}`,
        '--yes',
        '--',
        ...args,
        '--apphost',
        APP_HOST_PROJECT,
        '--non-interactive',
        '--nologo',
      ]),
    podman: (args) => capture('podman', args),
    now: () => Date.now(),
  }
}

/**
 * The Aspire CLI's version, which is the AppHost SDK's, so that it speaks the same
 * protocol as the running AppHost.
 */
export function aspireVersion(
  project: string = readFileSync(
    `${REPOSITORY_ROOT}${APP_HOST_PROJECT}`,
    'utf8',
  ),
): string {
  const version = /Sdk="Aspire\.AppHost\.Sdk\/([^"]+)"/.exec(project)?.[1]
  if (version === undefined) {
    throw new Error(`${APP_HOST_PROJECT} names no Aspire.AppHost.Sdk version.`)
  }
  return version
}

function capture(file: string, args: readonly string[]): CommandResult {
  const result = spawnSync(file, args, {
    cwd: REPOSITORY_ROOT,
    encoding: 'utf8',
  })
  if (result.error !== undefined) {
    return { status: 1, stdout: '', stderr: `${result.error.message}\n` }
  }
  return {
    status: result.status ?? 1,
    stdout: result.stdout,
    stderr: result.stderr,
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
