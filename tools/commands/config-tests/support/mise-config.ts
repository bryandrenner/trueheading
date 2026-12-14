/**
 * Reads mise.toml and mise.lock, for the tests that keep their versions and
 * tasks in step with the rest of the repository. mise.toml names each tool's
 * major version, and mise.lock records the exact version that mise installs.
 */

import { readFileSync } from 'node:fs'
import { parse } from 'smol-toml'

/** The parts of mise.toml that the tests read. */
export interface MiseConfig {
  readonly min_version: string
  readonly settings: { readonly task: Readonly<Record<string, unknown>> }
  readonly task_config: Readonly<Record<string, unknown>>
  readonly tools: Readonly<Record<string, string>>
  readonly vars: Readonly<Record<string, string>>
  readonly tasks: Readonly<Record<string, MiseTask>>
}

/** The parts of a task that the tests read. */
export interface MiseTask {
  readonly alias?: string | readonly string[]
  readonly hide?: boolean
  readonly run?: string | readonly unknown[]
  readonly confirm?: unknown
}

/** The parts of mise.lock that the tests read. */
export interface MiseLock {
  /** Each tool's locked versions. mise writes them as `[[tools.<name>]]`. */
  readonly tools: Readonly<Record<string, readonly MiseLockedTool[]>>
}

/** One version of a tool that mise.lock records. */
export interface MiseLockedTool {
  readonly version: string
  readonly backend: string
}

/** The Nx targets that `mise verify` runs, without and with `CI=true`. */
export interface VerifyTargets {
  readonly local: readonly string[]
  readonly ci: readonly string[]
}

export function readMiseConfig(): MiseConfig {
  return parse(
    readFileSync(new URL('../../../../mise.toml', import.meta.url), 'utf8'),
  ) as unknown as MiseConfig
}

export function readMiseLock(): MiseLock {
  return parse(
    readFileSync(new URL('../../../../mise.lock', import.meta.url), 'utf8'),
  ) as unknown as MiseLock
}

/**
 * The one version of a tool that mise.lock records, which is the version that
 * mise installs. Throws if the lockfile records none, or more than one.
 */
export function lockedVersion(tool: string): string {
  const locked = readMiseLock().tools[tool] ?? []
  const [only] = locked
  if (only === undefined || locked.length > 1) {
    throw new Error(
      `mise.lock should record one version of ${tool}, but records ${String(locked.length)}. Run \`mise lock\`.`,
    )
  }
  return only.version
}

/**
 * Reads the Nx targets that `check`, `test`, and `verify` share, from
 * mise.toml's `[vars]`: the fast ones, and with them, those that only `CI=true`
 * adds.
 */
export function readVerifyTargets(): VerifyTargets {
  const vars = readMiseConfig().vars
  const local = [
    ...listed(vars, 'check_targets'),
    ...listed(vars, 'test_targets'),
  ]
  return {
    local,
    ci: [
      ...local,
      ...listed(vars, 'ci_check_targets'),
      ...listed(vars, 'ci_test_targets'),
    ],
  }
}

// The space-separated targets in one of mise.toml's `[vars]`.
function listed(
  vars: Readonly<Record<string, string>>,
  name: string,
): readonly string[] {
  const value = vars[name]
  if (value === undefined) {
    throw new Error(`mise.toml's [vars] has no ${name}`)
  }
  return value.trim().split(/\s+/)
}
