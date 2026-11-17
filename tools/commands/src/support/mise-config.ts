/**
 * Reads mise.toml, for the tests that keep its versions in step with the rest of
 * the repository.
 */

import { readFileSync } from 'node:fs'
import { parse } from 'smol-toml'

/** The parts of mise.toml that the tests read. */
export interface MiseConfig {
  readonly min_version: string
  readonly tools: Readonly<Record<string, string>>
}

export function readMiseConfig(): MiseConfig {
  return parse(
    readFileSync(new URL('../../../../mise.toml', import.meta.url), 'utf8'),
  ) as unknown as MiseConfig
}
