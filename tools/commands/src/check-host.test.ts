import { describe, expect, it } from 'vitest'
import { check, main } from './check-host.ts'
import { type Terminal } from './workstation.ts'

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

function problems(workstation: FakeWorkstation): string[] {
  return [...check(workstation)]
    .filter((finding) => finding.isProblem)
    .map((finding) => finding.message)
}

/** Runs main, and captures what it printed. */
function run(
  workstation: FakeWorkstation,
  ...args: string[]
): { exitCode: number; stdout: string; stderr: string } {
  const out: string[] = []
  const err: string[] = []
  const terminal: Terminal = {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  }
  const exitCode = main(args, workstation, terminal)
  return { exitCode, stdout: out.join('\n'), stderr: err.join('\n') }
}

describe('the certificate', () => {
  it('is fine when trusted', () => {
    const workstation = new FakeWorkstation()

    expect(problems(workstation)).toEqual([])
    expect(workstation.calls).toEqual([CHECK_TRUST])
  })

  it('on macOS, names mise prep-host when untrusted', () => {
    expect(problems(new FakeWorkstation(false))).toEqual([
      "The HTTPS development certificate isn't trusted. Trust it with: mise prep-host",
    ])
  })

  it('off macOS, is no problem when untrusted, though it says so', () => {
    const workstation = new FakeWorkstation(false, 'linux')

    const findings = [...check(workstation)]

    expect(findings[0]).toEqual({
      message:
        "The HTTPS development certificate isn't trusted, so the browser warns about the Aspire dashboard",
      isProblem: false,
    })
    expect(problems(workstation)).toEqual([])
  })
})

describe('main', () => {
  it('says so on a wired checkout, and exits zero', () => {
    const result = run(new FakeWorkstation())

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain(
      'The HTTPS development certificate is trusted',
    )
    expect(result.stdout).toContain('No problems found')
    expect(result.stderr).toBe('')
  })

  it('prints nothing with --quiet on a wired checkout', () => {
    expect(run(new FakeWorkstation(), '--quiet')).toEqual({
      exitCode: 0,
      stdout: '',
      stderr: '',
    })
  })

  it('reports a problem, and exits nonzero', () => {
    const result = run(new FakeWorkstation(false))

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('Problem: The HTTPS development')
  })

  it('refuses an unknown argument', () => {
    const result = run(new FakeWorkstation(), '--fix')

    expect(result.exitCode).toBe(2)
    expect(result.stderr).toContain('--fix')
    expect(result.stderr).toContain('Usage:')
  })

  it('prints its usage with --help, checking nothing', () => {
    const workstation = new FakeWorkstation()

    const result = run(workstation, '--help')

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Usage:')
    expect(workstation.calls).toEqual([])
  })
})
