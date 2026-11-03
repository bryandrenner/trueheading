import { describe, expect, it } from 'vitest'
import { type LocalConfig } from './local-config.ts'
import { check, main } from './repo-check.ts'
import { type Terminal } from './workstation.ts'

const VALID: LocalConfig = { status: 'valid', settings: {} }

const CHECK_TRUST = 'dotnet dev-certs https --check --trust'

/** Records what would run, and answers as a workstation in a given state. */
class FakeWorkstation {
  readonly calls: string[] = []
  private readonly isTrusted: boolean
  private readonly system: string

  constructor(isTrusted = true, system = 'darwin') {
    this.isTrusted = isTrusted
    this.system = system
  }

  operatingSystem(): string {
    return this.system
  }

  succeeds(...command: readonly string[]): boolean {
    const line = command.join(' ')
    this.calls.push(line)
    if (line !== CHECK_TRUST) {
      throw new Error(`Unexpected command: ${line}`)
    }
    return this.isTrusted
  }
}

function problems(workstation: FakeWorkstation, config: LocalConfig): string[] {
  return [...check(workstation, config)]
    .filter((finding) => finding.isProblem)
    .map((finding) => finding.message)
}

/** Runs main, and captures what it printed. */
function run(
  workstation: FakeWorkstation,
  config: LocalConfig,
  ...args: string[]
): { exitCode: number; stdout: string; stderr: string } {
  const out: string[] = []
  const err: string[] = []
  const terminal: Terminal = {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  }
  const exitCode = main(args, workstation, () => config, terminal)
  return { exitCode, stdout: out.join('\n'), stderr: err.join('\n') }
}

describe('the certificate', () => {
  it('is fine when trusted', () => {
    const workstation = new FakeWorkstation()

    expect(problems(workstation, VALID)).toEqual([])
    expect(workstation.calls).toEqual([CHECK_TRUST])
  })

  it('on macOS, names just repo-wire when untrusted', () => {
    expect(problems(new FakeWorkstation(false), VALID)).toEqual([
      "The HTTPS development certificate isn't trusted. Trust it with: just repo-wire",
    ])
  })

  it('off macOS, is no problem when untrusted, though it says so', () => {
    const workstation = new FakeWorkstation(false, 'linux')

    const findings = [...check(workstation, VALID)]

    expect(findings[0]).toEqual({
      message:
        "The HTTPS development certificate isn't trusted, so the browser warns about the Aspire dashboard",
      isProblem: false,
    })
    expect(problems(workstation, VALID)).toEqual([])
  })
})

describe('the local configuration', () => {
  it('names just repo-wire when missing', () => {
    expect(problems(new FakeWorkstation(), { status: 'missing' })).toEqual([
      "config/local.json doesn't exist. Create it with: just repo-wire",
    ])
  })

  it('names each bad field and just repo-wire when invalid', () => {
    const config: LocalConfig = {
      status: 'invalid',
      issues: ['name must be a string', "color isn't a known setting"],
    }

    expect(problems(new FakeWorkstation(), config)).toEqual([
      'The local configuration is invalid: name must be a string. Correct config/local.json, or delete it and run: just repo-wire',
      "The local configuration is invalid: color isn't a known setting. Correct config/local.json, or delete it and run: just repo-wire",
    ])
  })
})

describe('main', () => {
  it('says so on a wired checkout, and exits zero', () => {
    const result = run(new FakeWorkstation(), VALID)

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain(
      'The HTTPS development certificate is trusted',
    )
    expect(result.stdout).toContain('The local configuration is valid')
    expect(result.stdout).toContain('No problems found')
    expect(result.stderr).toBe('')
  })

  it('prints nothing with --quiet on a wired checkout', () => {
    expect(run(new FakeWorkstation(), VALID, '--quiet')).toEqual({
      exitCode: 0,
      stdout: '',
      stderr: '',
    })
  })

  it('reports every problem, and exits nonzero', () => {
    const result = run(new FakeWorkstation(false), { status: 'missing' })

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('Problem: The HTTPS development')
    expect(result.stderr).toContain('Problem: config/local.json')
  })

  it('refuses an unknown argument', () => {
    const result = run(new FakeWorkstation(), VALID, '--fix')

    expect(result.exitCode).toBe(2)
    expect(result.stderr).toContain('--fix')
    expect(result.stderr).toContain('Usage:')
  })

  it('prints its usage with --help, checking nothing', () => {
    const workstation = new FakeWorkstation()

    const result = run(workstation, VALID, '--help')

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Usage:')
    expect(workstation.calls).toEqual([])
  })
})
