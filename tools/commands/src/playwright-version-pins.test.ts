/**
 * Tests that the end-to-end tests run on the same Playwright as the browser tests, since
 * `nx browsers ui` installs the browser only for the version that `ui` resolves.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

interface Lockfile {
  packages: Record<string, { version?: string }>
}

const LOCKFILE = JSON.parse(
  readFileSync(join(REPOSITORY_ROOT, 'package-lock.json'), 'utf8'),
) as Lockfile

/** Each version of the package that the lockfile installs, wherever it's nested. */
function installedVersions(name: string): string[] {
  return [
    ...new Set(
      Object.entries(LOCKFILE.packages)
        .filter(([path]) => path.endsWith(`node_modules/${name}`))
        .map(([, entry]) => entry.version ?? ''),
    ),
  ]
}

describe('Playwright', () => {
  it('is one version, for the browser tests and the end-to-end tests', () => {
    const [browserTests, ...others] = installedVersions('playwright')

    expect(others).toEqual([])
    expect(installedVersions('@playwright/test')).toEqual([browserTests])
    expect(installedVersions('playwright-core')).toEqual([browserTests])
  })
})
