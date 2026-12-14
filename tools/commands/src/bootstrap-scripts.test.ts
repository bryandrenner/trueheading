/**
 * Tests that the scripts run directly on Node, and that those that run when no
 * package may be installed, `mise prep`'s first check and `mise nuke`, need none.
 */

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SOURCE = new URL('./', import.meta.url)

const RUN_WITHOUT_PACKAGES = ['./check-workstation.ts', './nuke.ts']

const SCRIPTS = [
  ...RUN_WITHOUT_PACKAGES,
  './check-configs.ts',
  './check-secrets.ts',
  './check-host.ts',
  './check-session.ts',
  './check-deploy-env.ts',
]

describe('the scripts', () => {
  it.each(SCRIPTS)('%s runs directly on Node', (script) => {
    const path = fileURLToPath(new URL(script, SOURCE))

    const usage = execFileSync(process.execPath, [path, '--help'], {
      encoding: 'utf8',
    })

    expect(usage).toContain('Usage:')
  })
})

describe('the scripts that run without packages', () => {
  const modules = withTheirImports(RUN_WITHOUT_PACKAGES)

  // Otherwise the next test could pass without following any import.
  it('import others', () => {
    expect(modules).toContain('./workstation.ts')
  })

  it.each(modules)('%s imports only built-ins and its siblings', (module) => {
    expect(
      importsOf(module).filter(
        (name) => !name.startsWith('node:') && !name.startsWith('./'),
      ),
    ).toEqual([])
  })
})

/** The modules, and the siblings that they import, in turn. */
function withTheirImports(modules: readonly string[]): readonly string[] {
  // A Set also visits what's added to it while it's iterated.
  const found = new Set(modules)
  for (const module of found) {
    importsOf(module)
      .filter((name) => name.startsWith('./'))
      .forEach((name) => found.add(name))
  }
  return [...found]
}

function importsOf(module: string): readonly string[] {
  const source = readFileSync(new URL(module, SOURCE), 'utf8')
  return [
    ...source.matchAll(/^(?:import|export)\b(?:[^'"]*? from)? '(.+)'$/gm),
  ].map((match) => match[1] ?? '')
}
