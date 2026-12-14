/**
 * Tests that the deploy environments' files, in envs/, are ones that the scripts
 * can read, and that a contributor can copy the example's.
 */

import { describe, expect, it } from 'vitest'
import {
  knownEnvironments,
  liveObfuscatedPath,
  loadLiveConfig,
  loadWorkstationConfig,
  parseFlatYaml,
  readRepositoryFile,
  workstationSecretsPath,
} from '../src/environment-files.ts'

describe('the real environments', () => {
  it('include dev, but not the example', () => {
    expect(knownEnvironments()).toContain('dev')
    expect(knownEnvironments()).not.toContain('example')
  })

  it.each(knownEnvironments())('%s has a valid live config', (environment) => {
    expect(loadLiveConfig(environment).status).toBe('loaded')
  })
})

describe('the example environment', () => {
  it('has a valid config file of each kind', () => {
    expect(loadWorkstationConfig('example', readRepositoryFile).status).toBe(
      'loaded',
    )
    expect(loadLiveConfig('example', readRepositoryFile).status).toBe('loaded')
  })

  it.each([
    ['the workstation secrets', workstationSecretsPath('example')],
    ['the live obfuscated values', liveObfuscatedPath('example')],
  ])('shows %s in the same form', (_name, path) => {
    const example = parseFlatYaml(readRepositoryFile(path) ?? '')

    expect(Object.keys(example).every((key) => key.startsWith('TF_VAR_'))).toBe(
      true,
    )
    expect(Object.keys(example)).not.toEqual([])
  })
})
