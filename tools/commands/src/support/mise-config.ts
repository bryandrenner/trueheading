/**
 * Reads mise.toml, for the tests that keep its versions and tasks in step with
 * the rest of the repository.
 */

import { readFileSync } from 'node:fs'
import { parse } from 'smol-toml'

/** The parts of mise.toml that the tests read. */
export interface MiseConfig {
  readonly min_version: string
  readonly tools: Readonly<Record<string, string>>
  readonly vars: Readonly<Record<string, string>>
  readonly tasks: Readonly<Record<string, MiseTask>>
}

/** The parts of a task that the tests read. */
export interface MiseTask {
  readonly alias?: string | readonly string[]
  readonly hide?: boolean
  readonly run?: string | readonly unknown[]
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
