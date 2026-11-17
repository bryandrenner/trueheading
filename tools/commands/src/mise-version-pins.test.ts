/**
 * Tests that every tool in mise.toml is pinned to one exact version, and that
 * the mise that CI and cloud sessions install is the oldest that mise.toml
 * accepts, so that a workstation's mise can read what CI's wrote, such as
 * mise.lock.
 */

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readMiseConfig } from './support/mise-config.ts'

const config = readMiseConfig()

describe('the mise version pins', () => {
  it.each(Object.entries(config.tools))(
    'are exact for %s',
    (_tool, version) => {
      expect(version).toMatch(/^\d+\.\d+\.\d+$/)
    },
  )

  it("agree between min_version and CI's setup action", () => {
    const inSetup = /^ +version: (\S+)$/m.exec(
      readFileSync(
        new URL('../../../.github/actions/setup/action.yml', import.meta.url),
        'utf8',
      ),
    )?.[1]

    expect(inSetup).toBeDefined()
    expect(inSetup).toBe(config.min_version)
  })
})
