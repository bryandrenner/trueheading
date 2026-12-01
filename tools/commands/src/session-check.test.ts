import { describe, expect, it } from 'vitest'
import { check, main, type SessionWorkstation } from './session-check.ts'
import { type Terminal } from './workstation.ts'

interface PodmanMachine {
  State: string
  Resources: { Memory: number }
}

function podmanMachine(memoryMib = 4096, state = 'running'): PodmanMachine {
  return { State: state, Resources: { Memory: memoryMib } }
}

interface WorkstationState {
  operatingSystem?: string
  hasPodman?: boolean
  podmanVersion?: string
  /** The Podman machine, or none, which is the default only on Linux. */
  machine?: PodmanMachine | null
  isRunning?: boolean
}

/** Records what would run, and answers as a workstation in a given state. */
class FakeWorkstation implements SessionWorkstation {
  readonly calls: string[] = []
  private readonly state: WorkstationState

  constructor(state: WorkstationState = {}) {
    this.state = state
  }

  operatingSystem(): string {
    return this.state.operatingSystem ?? 'darwin'
  }

  hasCommand(command: string): boolean {
    return command === 'podman' && (this.state.hasPodman ?? true)
  }

  output(...command: readonly string[]): string {
    const line = this.record(command)
    if (line === 'podman --version') {
      return this.state.podmanVersion ?? 'podman version 6.1.4'
    }
    if (line === 'podman machine inspect') {
      const machine = this.machine()
      return JSON.stringify(machine === null ? [] : [machine])
    }
    throw new Error(`Unexpected command: ${line}`)
  }

  succeeds(...command: readonly string[]): boolean {
    const line = this.record(command)
    if (line === 'podman machine inspect') {
      return this.machine() !== null
    }
    if (line === 'podman info') {
      return this.state.isRunning ?? true
    }
    throw new Error(`Unexpected command: ${line}`)
  }

  private machine(): PodmanMachine | null {
    return this.state.machine === undefined
      ? podmanMachine()
      : this.state.machine
  }

  private record(command: readonly string[]): string {
    const line = command.join(' ')
    this.calls.push(line)
    return line
  }
}

function problemsOn(workstation: SessionWorkstation): string[] {
  return [...check(workstation)]
    .filter((finding) => finding.isProblem)
    .map((finding) => finding.message)
}

/** Runs main, and captures what it printed. */
function run(
  workstation: SessionWorkstation,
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

describe('podman', () => {
  it('has no problems in a session that is up', () => {
    expect(problemsOn(new FakeWorkstation())).toEqual([])
  })

  it('says how to install it when it is missing, and never runs it', () => {
    const workstation = new FakeWorkstation({ hasPodman: false })

    expect(problemsOn(workstation)).toEqual([
      'podman is unavailable. Install it as One-time workstation setup, in CONTRIBUTING.md, describes.',
    ])
    expect(workstation.calls).toEqual([])
  })
})

describe('the Podman machine', () => {
  it('is fine with exactly enough memory', () => {
    const workstation = new FakeWorkstation({ machine: podmanMachine(4096) })

    expect(problemsOn(workstation)).toEqual([])
  })

  it('gives a stopped machine with too little memory the command', () => {
    const workstation = new FakeWorkstation({
      machine: podmanMachine(2048, 'stopped'),
      isRunning: false,
    })

    expect(problemsOn(workstation)).toEqual([
      'The Podman machine has 2048 MiB of memory, and needs 4096. Give it more with: podman machine set --memory 4096',
      "The container runtime isn't running. Start it with: mise session-up",
    ])
  })

  it('stops a running machine with too little memory first', () => {
    const workstation = new FakeWorkstation({
      machine: podmanMachine(4095, 'running'),
    })

    expect(problemsOn(workstation)).toEqual([
      'The Podman machine has 4095 MiB of memory, and needs 4096. Give it more with this, which ends the containers in it: podman machine stop && podman machine set --memory 4096 && podman machine start',
    ])
  })

  it('gives a missing machine the command to create it, and nothing else', () => {
    const workstation = new FakeWorkstation({ machine: null, isRunning: false })

    expect(problemsOn(workstation)).toEqual([
      "There's no Podman machine. Create one with: podman machine init --memory 4096",
    ])
    expect(workstation.calls).not.toContain('podman info')
  })

  it('needs no machine for a podman symlink to Docker', () => {
    const workstation = new FakeWorkstation({
      podmanVersion: 'Docker version 29.0.0',
      machine: null,
    })

    expect(problemsOn(workstation)).toEqual([])
  })

  it('needs no machine on Linux', () => {
    const workstation = new FakeWorkstation({
      operatingSystem: 'linux',
      machine: null,
    })

    expect(problemsOn(workstation)).toEqual([])
    expect(workstation.calls).toEqual(['podman info'])
  })
})

describe('the container runtime', () => {
  it('names mise session-up when it is stopped', () => {
    expect(problemsOn(new FakeWorkstation({ isRunning: false }))).toEqual([
      "The container runtime isn't running. Start it with: mise session-up",
    ])
  })
})

describe('main', () => {
  it('says so when the session is up, and exits zero', () => {
    const result = run(new FakeWorkstation())

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('The Podman machine has enough memory')
    expect(result.stdout).toContain('The container runtime is running')
    expect(result.stdout).toContain('No problems found')
    expect(result.stderr).toBe('')
  })

  it('prints nothing with --quiet when the session is up', () => {
    expect(run(new FakeWorkstation(), '--quiet')).toEqual({
      exitCode: 0,
      stdout: '',
      stderr: '',
    })
  })

  it('names the fix, and exits nonzero, when the runtime is stopped', () => {
    const result = run(new FakeWorkstation({ isRunning: false }))

    expect(result.exitCode).toBe(1)
    expect(result.stdout).not.toContain('No problems found')
    expect(result.stderr).toContain(
      "Problem: The container runtime isn't running. Start it with: mise session-up",
    )
  })

  it('still names the fix with --quiet', () => {
    const result = run(new FakeWorkstation({ isRunning: false }), '--quiet')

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
