/**
 * Upgrades each .NET package to the newest version in its major version, and
 * updates the lockfiles. This matches what `^` gives npm's packages, which .NET
 * has no command for, since a version in Directory.Packages.props is a minimum
 * that resolves to itself.
 *
 * It edits that file directly, rather than passing each version to `dotnet
 * package update`, which crashes on a GlobalPackageReference, trying to write to
 * the SDK's own NuGet.targets, and removes the file's final newline.
 *
 * Usage, from anywhere in the repository, as part of:
 *
 *     mise upgrade-deps
 */

import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import {
  CommandFailedError,
  hostTerminal,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: upgrade-dotnet-deps

Upgrades each .NET package to the newest version in its major version, and updates the lockfiles.`

const SOLUTION = 'B2cStarter.slnx'

const CENTRAL_VERSIONS_FILE = 'Directory.Packages.props'

const DECLARING_ELEMENTS = ['PackageVersion', 'GlobalPackageReference'] as const

// Packages that move only together with something outside this file, as Nx's
// move only through `nx migrate`. docs/engineering/how-tos/dependencies.md says how to
// move each.
const HELD_PACKAGES: readonly HeldPackages[] = [
  {
    includes: (id) => id.startsWith('Aspire.'),
    movesWith: 'the Aspire SDK',
  },
  {
    includes: (id) =>
      id.startsWith('Microsoft.AspNetCore.') ||
      id === 'Microsoft.Extensions.ApiDescription.Server' ||
      id ===
        'Microsoft.Extensions.Diagnostics.HealthChecks.EntityFrameworkCore',
    movesWith: "the API's base image",
  },
  {
    includes: (id) => id.startsWith('Microsoft.EntityFrameworkCore.'),
    movesWith: 'the dotnet-ef tool',
  },
]

/** A package with a newer version in its major version. */
export interface OutdatedPackage {
  readonly id: string
  readonly currentVersion: string
  readonly latestVersion: string
}

/** The repository's .NET packages, behind an interface that tests can replace. */
export interface DotnetPackages {
  /** Returns what `dotnet list package --outdated --format json` prints. */
  listOutdated(): string
  readCentralVersions(): string
  writeCentralVersions(contents: string): void
  updateLockfiles(): void
}

/** Upgrades the packages, and returns the process's exit code. */
export function main(
  args: readonly string[],
  packages: DotnetPackages = new RepositoryDotnetPackages(),
  terminal: Terminal = hostTerminal,
): number {
  let help: boolean
  try {
    help = parseArguments(args)
  } catch (error) {
    terminal.err(`${errorMessage(error)}\n\n${USAGE}`)
    return 2
  }

  if (help) {
    terminal.out(USAGE)
    return 0
  }

  try {
    upgrade(packages, terminal)
    return 0
  } catch (error) {
    if (error instanceof CommandFailedError || error instanceof UpgradeError) {
      terminal.err(error.message)
      return 1
    }
    throw error
  }
}

/** Reports what stays held back, then upgrades the rest. */
export function upgrade(packages: DotnetPackages, terminal: Terminal): void {
  const outdated = parseOutdatedPackages(packages.listOutdated())

  const upgrades: OutdatedPackage[] = []
  for (const outdatedPackage of outdated) {
    const held = HELD_PACKAGES.find(({ includes }) =>
      includes(outdatedPackage.id),
    )
    if (held === undefined) {
      upgrades.push(outdatedPackage)
    } else {
      terminal.out(
        `==> Holding ${outdatedPackage.id} at ${outdatedPackage.currentVersion}, though ${outdatedPackage.latestVersion} is available, since it moves with ${held.movesWith}. See Upgrade .NET or Aspire, in docs/engineering/how-tos/dependencies.md.`,
      )
    }
  }

  if (upgrades.length === 0) {
    terminal.out('==> No other .NET package has a newer version to move to')
    return
  }

  // Prepares every edit first, so that a package it can't find changes nothing.
  const upgradedVersions = upgrades.reduce(
    withLatestVersion,
    packages.readCentralVersions(),
  )
  packages.writeCentralVersions(upgradedVersions)
  for (const { id, currentVersion, latestVersion } of upgrades) {
    terminal.out(
      `==> Upgraded ${id} from ${currentVersion} to ${latestVersion}`,
    )
  }

  try {
    packages.updateLockfiles()
  } catch (error) {
    if (error instanceof CommandFailedError) {
      throw new UpgradeError(
        `${error.message}\nThe lockfiles are now behind ${CENTRAL_VERSIONS_FILE}. Resolve the conflict that the restore reported, or undo the new versions, in git.`,
      )
    }
    throw error
  }
}

/**
 * Reads what `dotnet list package --outdated --format json` prints, once for each
 * package, however many projects use it.
 */
export function parseOutdatedPackages(report: string): OutdatedPackage[] {
  const { problems = [], projects } = JSON.parse(report) as OutdatedReport

  const errors = problems.filter(({ level }) => level === 'error')
  if (errors.length > 0) {
    throw new UpgradeError(
      `Couldn't list the outdated packages:\n${errors.map(({ text }) => text).join('\n')}`,
    )
  }

  const outdated = new Map<string, OutdatedPackage>()
  for (const { frameworks = [] } of projects) {
    for (const { topLevelPackages = [] } of frameworks) {
      for (const listed of topLevelPackages) {
        // An SDK adds these itself, at its own version, so the repository
        // declares no version of them to change.
        if (listed.autoReferenced === 'true') {
          continue
        }
        // `dotnet list` says so here if the package's sources no longer have it.
        if (!/^\d+(\.\d+)+/.test(listed.latestVersion)) {
          throw new UpgradeError(
            `Couldn't find a version of ${listed.id} to move to: ${listed.latestVersion}`,
          )
        }
        outdated.set(listed.id, {
          id: listed.id,
          currentVersion: listed.requestedVersion,
          latestVersion: listed.latestVersion,
        })
      }
    }
  }

  return [...outdated.values()].sort((a, b) => a.id.localeCompare(b.id))
}

export class RepositoryDotnetPackages implements DotnetPackages {
  listOutdated(): string {
    const command = [
      'list',
      SOLUTION,
      'package',
      '--outdated',
      '--highest-minor',
      '--format',
      'json',
    ]
    try {
      return execFileSync('dotnet', command, {
        cwd: REPOSITORY_ROOT,
        encoding: 'utf8',
        stdio: ['inherit', 'pipe', 'inherit'],
      })
    } catch {
      throw new CommandFailedError(['dotnet', ...command])
    }
  }

  readCentralVersions(): string {
    return readFileSync(centralVersionsPath(), 'utf8')
  }

  writeCentralVersions(contents: string): void {
    writeFileSync(centralVersionsPath(), contents)
  }

  updateLockfiles(): void {
    const command = [
      'restore',
      SOLUTION,
      '--force-evaluate',
      '--verbosity',
      'quiet',
    ]
    try {
      execFileSync('dotnet', command, {
        cwd: REPOSITORY_ROOT,
        stdio: 'inherit',
      })
    } catch {
      throw new CommandFailedError(['dotnet', ...command])
    }
  }
}

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

function centralVersionsPath(): string {
  return `${REPOSITORY_ROOT}${CENTRAL_VERSIONS_FILE}`
}

class UpgradeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UpgradeError'
  }
}

/** Packages that this leaves alone, and what they move with instead. */
interface HeldPackages {
  readonly includes: (id: string) => boolean
  readonly movesWith: string
}

/** The fields this reads of what `dotnet list package --format json` prints. */
interface OutdatedReport {
  readonly problems?: readonly {
    readonly level: string
    readonly text: string
  }[]
  readonly projects: readonly {
    readonly frameworks?: readonly {
      readonly topLevelPackages?: readonly {
        readonly id: string
        readonly requestedVersion: string
        readonly latestVersion: string
        readonly autoReferenced?: string
      }[]
    }[]
  }[]
}

function parseArguments(args: readonly string[]): boolean {
  const { values } = parseArgs({
    args: [...args],
    options: { help: { type: 'boolean', default: false } },
  })
  return values.help
}

function withLatestVersion(
  centralVersions: string,
  { id, currentVersion, latestVersion }: OutdatedPackage,
): string {
  for (const element of DECLARING_ELEMENTS) {
    const declaration = `<${element} Include="${id}" Version="${currentVersion}"`
    if (centralVersions.includes(declaration)) {
      return centralVersions.replace(
        declaration,
        `<${element} Include="${id}" Version="${latestVersion}"`,
      )
    }
  }
  throw new UpgradeError(
    `${CENTRAL_VERSIONS_FILE} doesn't declare ${id} at ${currentVersion}, in the form this expects, so nothing changed.`,
  )
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
