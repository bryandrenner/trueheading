/**
 * Tests that CI's `tofu` is the version that the `tofu-check` target runs, so
 * that formatting and syntax don't depend on which of them looked at a file.
 */

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

function read(path: string): string {
  return readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8')
}

describe('the OpenTofu version pins', () => {
  it('name one version', () => {
    const inSetup = /tofu_version: (\S+)/.exec(
      read('.github/actions/setup/action.yml'),
    )?.[1]
    const inChecks = /opentofu\/opentofu:(\d+\.\d+\.\d+)@/.exec(
      read('nx.json'),
    )?.[1]

    expect(inSetup).toBeDefined()
    expect(inSetup).toBe(inChecks)
  })
})
