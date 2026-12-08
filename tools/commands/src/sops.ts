/**
 * SOPS, which encrypts and decrypts the deploy environments' secrets files (see
 * Secrets, in docs/engineering/how-tos/deploying.md), behind an interface that
 * tests can replace. Each path is from the repository's root.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 */

import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { isJsonObject } from './json-schema.ts'

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

export interface Sops {
  /**
   * Returns the file's keys and values, or undefined if it can't decrypt it, such
   * as when it isn't encrypted, or none of your keys can. Each key is an
   * environment variable, so each value is a string.
   */
  decrypt(path: string): Readonly<Record<string, string>> | undefined
  /** Encrypts the file in place, and returns whether it could. */
  encryptInPlace(path: string): boolean
}

// SOPS inherits stderr, so that it says why it failed, and the terminal, so that
// a key that asks for a password, or a touch, can.
export const hostSops: Sops = {
  decrypt: (path) => {
    const result = spawnSync(
      'sops',
      ['decrypt', '--output-type', 'json', path],
      {
        cwd: REPOSITORY_ROOT,
        encoding: 'utf8',
        stdio: ['inherit', 'pipe', 'inherit'],
      },
    )
    if (result.error !== undefined || result.status !== 0) {
      return undefined
    }
    return stringsIn(result.stdout)
  },
  encryptInPlace: (path) =>
    spawnSync('sops', ['encrypt', '--in-place', path], {
      cwd: REPOSITORY_ROOT,
      stdio: 'inherit',
    }).status === 0,
}

// Returns undefined, rather than throwing, since a parser's error can quote what
// it read.
function stringsIn(json: string): Record<string, string> | undefined {
  let decrypted: unknown
  try {
    decrypted = JSON.parse(json)
  } catch {
    return undefined
  }
  return isJsonObject(decrypted) &&
    Object.values(decrypted).every((value) => typeof value === 'string')
    ? (decrypted as Record<string, string>)
    : undefined
}
