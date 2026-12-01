import { describe, expect, it } from 'vitest'
import { main } from './session-check.ts'
import { type Terminal } from './workstation.ts'

/** Records what would run, and answers as a workstation in a given state. */
class FakeWorkstation {
  readonly calls: string[] = []
  private readonly isRunning: boolean

  constructor(isRunning = true) {
    this.isRunning = isRunning
  }

  succeeds(...command: readonly string[]): boolean {
    const line = command.join(' ')
    this.calls.push(line)
    if (line !== 'podman info') {
      throw new Error(`Unexpected command: ${line}`)
    }
    return this.isRunning
  }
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

describe('main', () => {
  it('says so when the container runtime is running, and exits zero', () => {
    const result = run(new FakeWorkstation())

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('The container runtime is running')
    expect(result.stdout).toContain('No problems found')
    expect(result.stderr).toBe('')
  })

  it('prints nothing with --quiet when the runtime is running', () => {
    expect(run(new FakeWorkstation(), '--quiet')).toEqual({
      exitCode: 0,
      stdout: '',
      stderr: '',
    })
  })

  it('names mise session-up when the runtime is stopped, and exits nonzero', () => {
    const result = run(new FakeWorkstation(false))

    expect(result.exitCode).toBe(1)
    expect(result.stdout).not.toContain('No problems found')
    expect(result.stderr).toContain(
      "Problem: The container runtime isn't running. Start it with: mise session-up",
    )
  })

  it('still names the fix with --quiet', () => {
    const result = run(new FakeWorkstation(false), '--quiet')

    expect(result.exitCode).toBe(1)
    expect(result.stdout).toBe('')
    expect(result.stderr).toContain('mise session-up')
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
