/**
 * Reports each dependency exception that's due for review, or isn't recorded,
 * changing nothing. An exception is an npm override, a NuGet transitive pin, or
 * a vulnerability that OSV-Scanner ignores. Each works around a dependency that
 * hasn't caught up, so each is revisited by a date, at most 30 days ahead.
 *
 * dependency-overrides.toml records each override and transitive pin, with why,
 * when to remove it, and when to review it. osv-scanner.toml records each
 * ignore. This runs locally, in `mise verify`, so a due review reaches every
 * contributor, rather than only CI's scans. It isn't cached, since the date
 * changes outside the working tree.
 *
 * Like the other scripts here, it imports only Node's built-in modules, so it
 * reads the two TOML files with a parser for only the part of TOML they use.
 *
 * Usage, from the repository's root, through Nx:
 *
 *     nx check-dependency-exceptions workspace
 */

import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fine, type Finding, problem, runCheck } from './check-runner.ts'
import { hostTerminal, type Terminal } from './workstation.ts'

/** How far ahead a review may be set, so that none is parked indefinitely. */
export const MAX_REVIEW_DAYS = 30

export const MANIFEST = 'dependency-overrides.toml'
export const OSV_CONFIG = 'osv-scanner.toml'

const USAGE = `Usage: check-dependency-exceptions [--quiet]

Reports each npm override, NuGet transitive pin, and ignored vulnerability that's
due for review, or isn't recorded, without changing anything.

  --quiet  print only what's wrong, if anything`

const AFTER_PROBLEMS = `See "Override or pin a dependency", and "Review an override, a pin, or an ignored vulnerability", in docs/engineering/how-tos/dependencies.md.`

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

/** An exception that a contributor recorded, with when to review it. */
export interface RecordedException {
  /** Names it in a message, such as `npm override of minimatch for nx`. */
  readonly label: string
  /** Matches it to what's actually in effect. Absent for an ignore. */
  readonly key?: string
  readonly reason: string | undefined
  readonly removeOnce: string | undefined
  /** An ISO date, such as `2027-01-08`, or undefined if it has none. */
  readonly reviewBy: string | undefined
  /** The field that holds the date, as the contributor would edit it. */
  readonly dateField: 'reviewBy' | 'ignoreUntil'
  readonly file: string
}

/** The exceptions in effect, and those recorded, read from the repository. */
export interface DependencyExceptions {
  /** Each npm override in effect, keyed as `parent > package`. */
  readonly npmOverrides: readonly string[]
  /** Each NuGet transitive pin in effect, by package. */
  readonly transitivePins: readonly string[]
  readonly recorded: readonly RecordedException[]
}

/** The repository's files, behind an interface that tests can replace. */
export interface RepositoryFiles {
  read(path: string): string
  /** Every project, props, and targets file that may reference a package. */
  projectFiles(): readonly string[]
}

/** Checks the repository, and returns the process's exit code. */
export function main(
  args: readonly string[],
  files: RepositoryFiles = new CheckoutFiles(REPOSITORY_ROOT),
  today: string = localDate(new Date()),
  terminal: Terminal = hostTerminal,
): number {
  return runCheck(
    {
      usage: USAGE,
      findings: () => checkRepository(files, today),
      afterProblems: AFTER_PROBLEMS,
    },
    args,
    terminal,
  )
}

/** Reads the repository, then checks it, reporting a file it can't read. */
function* checkRepository(
  files: RepositoryFiles,
  today: string,
): Generator<Finding> {
  let exceptions: DependencyExceptions
  try {
    exceptions = readExceptions(files)
  } catch (error) {
    if (error instanceof UnreadableFileError) {
      yield problem(error.message)
      return
    }
    throw error
  }
  yield* check(exceptions, today)
}

/** Yields a problem for each exception that's due, unrecorded, or incomplete. */
export function* check(
  exceptions: DependencyExceptions,
  today: string,
): Generator<Finding> {
  const recordedKeys = new Set(
    exceptions.recorded.flatMap((entry) => entry.key ?? []),
  )
  let problems = 0

  for (const key of exceptions.npmOverrides) {
    if (!recordedKeys.has(npmKey(key))) {
      problems++
      yield problem(
        `The npm override of ${describeNpmKey(key)}, in package.json, isn't in ${MANIFEST}. Add an [[npm]] entry for it.`,
      )
    }
  }
  for (const name of exceptions.transitivePins) {
    if (!recordedKeys.has(nugetKey(name))) {
      problems++
      yield problem(
        `${name} is pinned in Directory.Packages.props, though no project references it, but isn't in ${MANIFEST}. Add a [[nuget]] entry for it, or reference it from the projects that need it.`,
      )
    }
  }

  const inEffect = new Set([
    ...exceptions.npmOverrides.map(npmKey),
    ...exceptions.transitivePins.map(nugetKey),
  ])
  for (const entry of exceptions.recorded) {
    for (const message of entryProblems(entry, inEffect, today)) {
      problems++
      yield problem(message)
    }
  }

  if (problems === 0) {
    yield fine(summary(exceptions))
  }
}

/** Reads the exceptions in effect, and those recorded, from the repository. */
export function readExceptions(files: RepositoryFiles): DependencyExceptions {
  return {
    npmOverrides: npmOverrides(files.read('package.json')),
    transitivePins: transitivePins(
      files.read('Directory.Packages.props'),
      files.projectFiles().map((path) => files.read(path)),
    ),
    recorded: [
      ...manifestEntries(files.read(MANIFEST)),
      ...ignoredVulnerabilities(files.read(OSV_CONFIG)),
    ],
  }
}

/** Reads the checkout's files from its root. */
export class CheckoutFiles implements RepositoryFiles {
  private readonly root: string

  constructor(root: string) {
    this.root = root
  }

  read(path: string): string {
    return readFileSync(join(this.root, path), 'utf8')
  }

  // Not `**/*.csproj`, since a build copies files into `bin/` and `obj/`, and
  // `node_modules` holds packages' own.
  projectFiles(): readonly string[] {
    return ['*', 'apps/*', 'libs/*']
      .flatMap((folder) =>
        globSync(`${folder}/*.{csproj,props,targets}`, { cwd: this.root }),
      )
      .filter((path) => path !== 'Directory.Packages.props')
  }
}

/** Today's date where the contributor is, as `YYYY-MM-DD`. */
export function localDate(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${String(now.getFullYear())}-${month}-${day}`
}

function entryProblems(
  entry: RecordedException,
  inEffect: ReadonlySet<string>,
  today: string,
): string[] {
  const where = `${entry.label}, in ${entry.file},`
  if (entry.key !== undefined && !inEffect.has(entry.key)) {
    return [`${where} is no longer in effect. Remove its entry.`]
  }

  const problems: string[] = []
  if (isBlank(entry.reason)) {
    problems.push(`${where} has no reason.`)
  }
  if (entry.key !== undefined && isBlank(entry.removeOnce)) {
    problems.push(`${where} has no removeOnce.`)
  }

  const date = entry.reviewBy
  if (date === undefined) {
    problems.push(`${where} has no ${entry.dateField} date.`)
  } else if (date <= today) {
    const removeOnce =
      entry.removeOnce === undefined
        ? ''
        : ` Remove it once this holds: ${entry.removeOnce}`
    problems.push(
      `${where} was due for review on ${date}.${removeOnce} Otherwise, check again, and set ${entry.dateField} to a later date.`,
    )
  } else if (daysBetween(today, date) > MAX_REVIEW_DAYS) {
    problems.push(
      `${where} sets ${entry.dateField} to ${date}, more than ${String(MAX_REVIEW_DAYS)} days ahead. Set it no later than ${addDays(today, MAX_REVIEW_DAYS)}.`,
    )
  }
  return problems
}

function summary(exceptions: DependencyExceptions): string {
  const dates = exceptions.recorded
    .flatMap((entry) => entry.reviewBy ?? [])
    .sort()
  const next = dates[0] === undefined ? '' : `, the next due on ${dates[0]}`
  return `Each of the ${String(exceptions.recorded.length)} dependency exceptions is recorded, and reviewed in time${next}`
}

// --- package.json ---

/**
 * Flattens npm's `overrides` into one key per overridden package, as
 * `parent > package`, or `package` alone for an override at the top level.
 * A `.` key sets the parent's own version, so it's that package's override.
 */
function npmOverrides(packageJson: string): string[] {
  const { overrides } = JSON.parse(packageJson) as {
    overrides?: Record<string, unknown>
  }
  return flattenOverrides(overrides ?? {}, [])
}

function flattenOverrides(
  overrides: Record<string, unknown>,
  parents: readonly string[],
): string[] {
  return Object.entries(overrides).flatMap(([name, value]) => {
    if (name === '.') {
      return [parents.join(' > ')]
    }
    if (typeof value === 'string') {
      return [[...parents, name].join(' > ')]
    }
    return flattenOverrides(value as Record<string, unknown>, [
      ...parents,
      name,
    ])
  })
}

function npmKey(path: string): string {
  return `npm:${path}`
}

function describeNpmKey(path: string): string {
  const names = path.split(' > ')
  const name = names.pop() ?? path
  return names.length === 0 ? name : `${name} for ${names.join(' > ')}`
}

// --- Directory.Packages.props ---

/**
 * The packages that Directory.Packages.props versions, but no project
 * references. With `CentralPackageTransitivePinningEnabled`, each pins the
 * version that every project resolves it at, though only through others.
 */
function transitivePins(
  packagesProps: string,
  projectFiles: readonly string[],
): string[] {
  const referenced = new Set(
    projectFiles.flatMap((file) =>
      includes(file, 'PackageReference').map((name) => name.toLowerCase()),
    ),
  )
  return includes(packagesProps, 'PackageVersion').filter(
    (name) => !referenced.has(name.toLowerCase()),
  )
}

/** The `Include` of each element of a kind, though its attributes span lines. */
function includes(xml: string, element: string): string[] {
  const pattern = new RegExp(`<${element}\\s[^>]*?Include="([^"]+)"`, 'g')
  return [...xml.matchAll(pattern)].flatMap((match) => match[1] ?? [])
}

function nugetKey(name: string): string {
  return `nuget:${name.toLowerCase()}`
}

// --- dependency-overrides.toml ---

function manifestEntries(manifest: string): RecordedException[] {
  return [
    ...tomlTables(manifest, 'npm', MANIFEST).map((entry) => {
      const name = entry.get('package') ?? '?'
      const parent = entry.get('parent')
      const path = parent === undefined ? name : `${parent} > ${name}`
      return recorded(
        entry,
        `The npm override of ${describeNpmKey(path)}`,
        npmKey(path),
      )
    }),
    ...tomlTables(manifest, 'nuget', MANIFEST).map((entry) => {
      const name = entry.get('package') ?? '?'
      return recorded(entry, `The NuGet pin of ${name}`, nugetKey(name))
    }),
  ]
}

function recorded(
  entry: TomlTable,
  label: string,
  key: string,
): RecordedException {
  return {
    label,
    key,
    reason: entry.get('reason'),
    removeOnce: entry.get('removeOnce'),
    reviewBy: entry.get('reviewBy'),
    dateField: 'reviewBy',
    file: MANIFEST,
  }
}

// --- osv-scanner.toml ---

function ignoredVulnerabilities(osvConfig: string): RecordedException[] {
  return tomlTables(osvConfig, 'IgnoredVulns', OSV_CONFIG).map((entry) => ({
    label: `The ignore of ${entry.get('id') ?? '?'}`,
    reason: entry.get('reason'),
    removeOnce: undefined,
    reviewBy: entry.get('ignoreUntil'),
    dateField: 'ignoreUntil',
    file: OSV_CONFIG,
  }))
}

// --- TOML ---

/** A file that this check can't read, named in its message. */
export class UnreadableFileError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UnreadableFileError'
  }
}

/** One table's keys, each value as written: a string's text, or a date. */
type TomlTable = ReadonlyMap<string, string>

const TABLE_HEADER = /^\[\[?\s*([A-Za-z0-9_-]+)\s*\]\]?$/
const KEY_VALUE = /^([A-Za-z0-9_-]+)\s*=\s*(.+)$/
const BASIC_STRING = /^"(?:[^"\\]|\\.)*"$/
const LITERAL_STRING = /^'([^']*)'$/
const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * Each `[[name]]` table in a TOML file, in order. It reads only what these files
 * use: tables, and one-line keys whose values are strings or dates, with
 * comments. It skips every other table, and fails on anything else in the
 * tables it reads, rather than misreading it.
 */
function tomlTables(toml: string, name: string, file: string): TomlTable[] {
  const tables: Map<string, string>[] = []
  let current: Map<string, string> | undefined
  for (const [index, rawLine] of toml.split('\n').entries()) {
    const line = rawLine.replace(/\s+#[^"']*$/, '').trim()
    if (line === '' || line.startsWith('#')) {
      continue
    }
    const header = TABLE_HEADER.exec(line)
    if (header !== null) {
      current =
        line.startsWith('[[') && header[1] === name ? new Map() : undefined
      if (current !== undefined) {
        tables.push(current)
      }
      continue
    }
    if (current === undefined) {
      continue
    }
    const keyValue = KEY_VALUE.exec(line)
    const value = tomlValue(keyValue?.[2]?.trim() ?? '')
    if (keyValue?.[1] === undefined || value === undefined) {
      throw new UnreadableFileError(
        `${file}, line ${String(index + 1)}, isn't a key with a string or a date, which is all this check reads in a [[${name}]] table.`,
      )
    }
    current.set(keyValue[1], value)
  }
  return tables
}

function tomlValue(value: string): string | undefined {
  if (BASIC_STRING.test(value)) {
    return JSON.parse(value) as string
  }
  return (
    LITERAL_STRING.exec(value)?.[1] ??
    (LOCAL_DATE.test(value) ? value : undefined)
  )
}

// --- Values ---

function isBlank(value: string | undefined): boolean {
  return value === undefined || value.trim() === ''
}

function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * 86_400_000)
    .toISOString()
    .slice(0, 10)
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
