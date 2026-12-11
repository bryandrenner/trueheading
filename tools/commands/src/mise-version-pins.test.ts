/**
 * Tests that mise.lock locks every tool in mise.toml at one exact version,
 * within the major version that mise.toml names, and that the mise that CI and
 * cloud sessions install is the oldest that mise.toml accepts, so that a
 * workstation's mise can read what CI's wrote, such as mise.lock.
 */

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readMiseConfig, readMiseLock } from './support/mise-config.ts'

const config = readMiseConfig()
const lock = readMiseLock()

describe('the mise version pins', () => {
  it.each(Object.entries(config.tools))(
    "lock %s at one exact version, within mise.toml's range",
    (tool, range) => {
      const versions = (lock.tools[tool] ?? []).map(({ version }) => version)

      expect(versions).toHaveLength(1)
      expect(versions[0]).toMatch(/^\d+\.\d+\.\d+$/)
      expect(versions[0]?.startsWith(`${range}.`)).toBe(true)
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
