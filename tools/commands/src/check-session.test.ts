import { describe, expect, it } from 'vitest'
import { check, main } from './check-session.ts'
import {
  FakePodmanWorkstation,
  podmanMachine,
} from './support/podman-workstation.ts'
import type { Terminal } from './workstation.ts'

function problemsOn(workstation: FakePodmanWorkstation): string[] {
  return [...check(workstation)]
    .filter((finding) => finding.isProblem)
    .map((finding) => finding.message)
}

/** Runs main, and captures what it printed. */
function run(
  workstation: FakePodmanWorkstation,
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

const NOT_RUNNING =
  "The container runtime isn't running. Start it with: mise prep-session"

describe('the container runtime', () => {
  it('has no problems in a session that is up', () => {
    expect(problemsOn(new FakePodmanWorkstation())).toEqual([])
  })

  it('names mise prep-session when it is stopped', () => {
    expect(problemsOn(new FakePodmanWorkstation({ isRunning: false }))).toEqual(
      [NOT_RUNNING],
    )
  })

  it('is checked on Linux, which has no machine', () => {
    const workstation = new FakePodmanWorkstation({
      operatingSystem: 'linux',
      machine: null,
      isRunning: false,
    })

    expect(problemsOn(workstation)).toEqual([NOT_RUNNING])
  })
})

// So that a contributor isn't told to start what they can't.
describe('what the workstation lacks', () => {
  it('is named instead, if Podman is missing', () => {
    const workstation = new FakePodmanWorkstation({ hasPodman: false })

    expect(problemsOn(workstation)).toEqual([
      'podman is unavailable. Install it as One-time workstation setup, in CONTRIBUTING.md, describes.',
    ])
  })

  it('is named instead, if the Podman machine is missing', () => {
    const workstation = new FakePodmanWorkstation({
      machine: null,
      isRunning: false,
    })

    expect(problemsOn(workstation)).toEqual([
      "There's no Podman machine. Create one with: podman machine init --memory 4096",
    ])
    expect(workstation.calls).not.toContain('podman info')
  })

  it('is named first, if the machine has too little memory', () => {
    const workstation = new FakePodmanWorkstation({
      machine: podmanMachine(2048, 'stopped'),
      isRunning: false,
    })

    expect(problemsOn(workstation)).toEqual([
      'The Podman machine has 2048 MiB of memory, and needs 4096. Give it more with: podman machine set --memory 4096',
      NOT_RUNNING,
    ])
  })
})

describe('main', () => {
  it('says so when the session is up, and exits zero', () => {
    const result = run(new FakePodmanWorkstation())

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('The Podman machine has enough memory')
    expect(result.stdout).toContain('The container runtime is running')
    expect(result.stdout).toContain('No problems found')
    expect(result.stderr).toBe('')
  })

  it('prints nothing with --quiet when the session is up', () => {
    expect(run(new FakePodmanWorkstation(), '--quiet')).toEqual({
      exitCode: 0,
      stdout: '',
      stderr: '',
    })
  })

  it('names the fix, and exits nonzero, when the runtime is stopped', () => {
    const result = run(new FakePodmanWorkstation({ isRunning: false }))

    expect(result.exitCode).toBe(1)
    expect(result.stdout).not.toContain('No problems found')
    expect(result.stderr).toContain(`Problem: ${NOT_RUNNING}`)
  })

  it('still names the fix with --quiet', () => {
    const result = run(
      new FakePodmanWorkstation({ isRunning: false }),
      '--quiet',
    )

    expect(result.exitCode).toBe(1)
    expect(result.stdout).toBe('')
    expect(result.stderr).toContain('mise prep-session')
  })

  it('refuses an unknown argument', () => {
    const result = run(new FakePodmanWorkstation(), '--fix')

    expect(result.exitCode).toBe(2)
    expect(result.stderr).toContain('--fix')
    expect(result.stderr).toContain('Usage:')
  })

  it('prints its usage with --help, checking nothing', () => {
    const workstation = new FakePodmanWorkstation()

    const result = run(workstation, '--help')

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Usage:')
    expect(workstation.calls).toEqual([])
  })
})
