import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CommandFailedError, HostWorkstation } from './workstation.ts'

describe('HostWorkstation', () => {
  const workstation = new HostWorkstation()

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it.each([
    ['true', true],
    ['1', true],
    ['', false],
  ])('treats CI set to "%s" as CI: %s', (value, expected) => {
    vi.stubEnv('CI', value)

    expect(workstation.isContinuousIntegration()).toBe(expected)
  })

  it('finds commands on the PATH', () => {
    expect(workstation.hasCommand('sh')).toBe(true)
    expect(workstation.hasCommand('no-such-command')).toBe(false)
  })

  it('returns what a command printed', () => {
    expect(workstation.output('echo', 'hello')).toBe('hello\n')
  })

  it('names a command that fails', () => {
    expect(() => workstation.output('false')).toThrow(CommandFailedError)
    expect(() => workstation.output('false')).toThrow(
      'This command failed: false',
    )
  })

  it("reports a command's result", () => {
    expect(workstation.succeeds('true')).toBe(true)
    expect(workstation.succeeds('false')).toBe(false)
    expect(workstation.succeeds('no-such-command')).toBe(false)
  })

  it('reads the running Node version, without its leading v', () => {
    expect(workstation.nodeVersion()).toBe(process.version.slice(1))
  })

  it('reads the required Node version from .nvmrc', () => {
    const nvmrc = new URL('../../../.nvmrc', import.meta.url)

    expect(workstation.requiredNodeVersion()).toBe(
      readFileSync(nvmrc, 'utf8').trim(),
    )
  })
})
