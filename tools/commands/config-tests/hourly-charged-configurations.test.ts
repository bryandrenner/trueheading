/**
 * Tests that each configuration that `mise provision-deploy-env` applies is there,
 * since the script names its folder.
 */

import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { HOURLY_CHARGED_CONFIGURATIONS } from '../src/environment-up-down.ts'

describe('the hourly-charged configurations', () => {
  it.each(HOURLY_CHARGED_CONFIGURATIONS)(
    '%s is an OpenTofu configuration',
    (configuration) => {
      const versions = new URL(
        `../../../${configuration}/versions.tf`,
        import.meta.url,
      )

      expect(existsSync(versions)).toBe(true)
    },
  )
})
