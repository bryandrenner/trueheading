/**
 * Tests that the `tofu` that mise installs, which CI's syntax check and the
 * commit hook run, is the version that the `tofu-check` target runs, so that
 * formatting and syntax don't depend on which of them looked at a file.
 */

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readMiseConfig } from './support/mise-config.ts'

describe('the OpenTofu version pins', () => {
  it('name one version', () => {
    const inMise = readMiseConfig().tools['opentofu']
    const inChecks = /opentofu\/opentofu:(\d+\.\d+\.\d+)@/.exec(
      readFileSync(new URL('../../../nx.json', import.meta.url), 'utf8'),
    )?.[1]

    expect(inMise).toBeDefined()
    expect(inMise).toBe(inChecks)
  })
})
