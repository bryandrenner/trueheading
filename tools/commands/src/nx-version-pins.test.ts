/**
 * Tests that Nx and its plugins are pinned to one exact version.
 *
 * They move in lockstep, through `nx migrate`, which also runs the migrations
 * that a new version needs. A range would let `npm update`, and so
 * `mise deps-upgrade`, move them without either.
 */

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const packageJson = JSON.parse(
  readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'),
) as { devDependencies: Record<string, string> }

const nxPackages = Object.entries(packageJson.devDependencies).filter(
  ([name]) => name === 'nx' || name.startsWith('@nx/'),
)

describe('the Nx version pins', () => {
  it('cover Nx itself', () => {
    expect(nxPackages.map(([name]) => name)).toContain('nx')
  })

  it.each(nxPackages)('are exact for %s', (_name, version) => {
    expect(version).toMatch(/^\d+\.\d+\.\d+$/)
  })

  it('name one version', () => {
    expect(new Set(nxPackages.map(([, version]) => version)).size).toBe(1)
  })
})
