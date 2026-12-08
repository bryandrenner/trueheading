/**
 * Tests what lets these scripts run on a fresh clone: `mise prep` and the check
 * targets run before anything is installed, and `mise nuke` once it's all
 * deleted, on Node alone.
 */

import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SOURCE = new URL('./', import.meta.url)

const MODULES = readdirSync(SOURCE).filter(
  (name) => name.endsWith('.ts') && !name.endsWith('.test.ts'),
)

const SCRIPTS_WITHOUT_PACKAGES = [
  'check-workstation.ts',
  'check-deps.ts',
  'check-configs.ts',
  'check-secrets.ts',
  'check-host.ts',
  'check-session.ts',
  'check-deploy-env.ts',
  'nuke.ts',
]

describe('the scripts that run without packages', () => {
  it.each(SCRIPTS_WITHOUT_PACKAGES)('%s runs directly on Node', (script) => {
    const path = fileURLToPath(new URL(script, SOURCE))

    const usage = execFileSync(process.execPath, [path, '--help'], {
      encoding: 'utf8',
    })

    expect(usage).toContain('Usage:')
  })
})

describe('the modules', () => {
  it('include the scripts that run without packages', () => {
    expect(MODULES).toEqual(expect.arrayContaining(SCRIPTS_WITHOUT_PACKAGES))
  })

  it.each(MODULES)('%s imports only built-ins and its siblings', (module) => {
    const source = readFileSync(new URL(module, SOURCE), 'utf8')

    const imports = [
      ...source.matchAll(/^(?:import|export)\b[^'"]*? from '(.+)'$/gm),
    ].map((match) => match[1] ?? '')

    expect(
      imports.filter(
        (name) => !name.startsWith('node:') && !name.startsWith('./'),
      ),
    ).toEqual([])
  })
})
