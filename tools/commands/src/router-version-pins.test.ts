/**
 * Tests that TanStack Router's CLI and its Vite plugin write each SPA's route tree with
 * the same generator, since each depends on an exact version of it, and two versions may
 * write different trees, each undoing the other's.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

interface Lockfile {
  packages: Record<string, { dependencies?: Record<string, string> }>
}

const LOCKFILE = JSON.parse(
  readFileSync(join(REPOSITORY_ROOT, 'package-lock.json'), 'utf8'),
) as Lockfile

function generatorOf(name: string): string | undefined {
  return LOCKFILE.packages[`node_modules/${name}`]?.dependencies?.[
    '@tanstack/router-generator'
  ]
}

describe('TanStack Router’s generator', () => {
  it('is one version, for its CLI and its Vite plugin', () => {
    const plugin = generatorOf('@tanstack/router-plugin')

    expect(plugin).toBeDefined()
    expect(generatorOf('@tanstack/router-cli')).toBe(plugin)
  })
})
