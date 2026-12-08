/**
 * Tests what lets these scripts run on a fresh clone: `mise prep` and the check
 * targets run before anything is installed, on Node alone.
 */

import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SOURCE = new URL('./', import.meta.url)

const MODULES = readdirSync(SOURCE).filter(
  (name) => name.endsWith('.ts') && !name.endsWith('.test.ts'),
)

const CHECK_SCRIPTS = [
  'check-workstation.ts',
  'check-deps.ts',
  'check-configs.ts',
  'check-secrets.ts',
  'check-host.ts',
  'check-session.ts',
  'check-deploy-env.ts',
]

describe('the check scripts', () => {
  it.each(CHECK_SCRIPTS)('%s runs directly on Node', (script) => {
    const path = fileURLToPath(new URL(script, SOURCE))

    const usage = execFileSync(process.execPath, [path, '--help'], {
      encoding: 'utf8',
    })

    expect(usage).toContain('Usage:')
  })
})

describe('the modules', () => {
  it('include the check scripts', () => {
    expect(MODULES).toEqual(expect.arrayContaining(CHECK_SCRIPTS))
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
