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
 * Reads the targets of the `verify` task's two `nx run-many` commands: the
 * first, in the branch where `CI` is `true`, and the second, in the other.
 */
export function readVerifyTargets(): VerifyTargets {
  const run = readMiseConfig().tasks['verify']?.run
  if (typeof run !== 'string') {
    throw new Error("mise.toml's verify task has no run script")
  }

  const [ci, local, ...others] = [...run.matchAll(/run-many -t ([^\n]+)/g)].map(
    (match) => targetsOf(match[1] ?? ''),
  )
  if (ci === undefined || local === undefined || others.length > 0) {
    throw new Error(
      "mise.toml's verify task doesn't have exactly two `nx run-many -t` commands",
    )
  }
  return { local, ci }
}

// The words of a `run-many -t` command's rest, up to its first option.
function targetsOf(rest: string): readonly string[] {
  const words = rest.trim().split(/\s+/)
  const firstOption = words.findIndex((word) => word.startsWith('-'))
  return firstOption === -1 ? words : words.slice(0, firstOption)
}
