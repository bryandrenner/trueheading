import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  check,
  CommandFailedError,
  HostWorkstation,
  main,
  type Terminal,
  type Workstation,
} from './machine-check.ts'

// Spelled out, rather than imported, so that dropping a tool fails.
const EVERY_TOOL = [
  'podman',
  'dotnet',
  'tofu',
  'aws',
  'sops',
  'gh',
  'jq',
  'nx',
  'python3',
]

const ALL_BUT_GH = EVERY_TOOL.filter((tool) => tool !== 'gh')

const SCRIPT = fileURLToPath(new URL('machine-check.ts', import.meta.url))

interface PodmanMachine {
  State: string
  Resources: { Memory: number }
}

function podmanMachine(memoryMib = 4096, state = 'stopped'): PodmanMachine {
  return { State: state, Resources: { Memory: memoryMib } }
}

interface WorkstationState {
  operatingSystem?: string
  nodeVersion?: string
  commands?: readonly string[]
  podmanVersion?: string
  machine?: PodmanMachine
  failingCommand?: string
}

/** Records what would run, and answers as a workstation in a given state. */
class FakeWorkstation implements Workstation {
  readonly calls: string[] = []
  private readonly state: WorkstationState

  constructor(state: WorkstationState = {}) {
    this.state = state
  }

  operatingSystem(): string {
    return this.state.operatingSystem ?? 'darwin'
  }

  nodeVersion(): string {
    return this.state.nodeVersion ?? '26.12.1'
  }

  requiredNodeVersion(): string {
    return '26.12.1'
  }

  hasCommand(command: string): boolean {
    return (this.state.commands ?? EVERY_TOOL).includes(command)
  }

  output(...command: readonly string[]): string {
    const line = command.join(' ')
    this.calls.push(line)
    if (line === this.state.failingCommand) {
      throw new CommandFailedError(command)
    }
    if (line === 'podman --version') {
      return this.state.podmanVersion ?? 'podman version 6.1.4'
    }
    if (line === 'podman machine inspect') {
      return JSON.stringify(this.state.machine ? [this.state.machine] : [])
    }
    throw new Error(`Unexpected command: ${line}`)
  }

  succeeds(...command: readonly string[]): boolean {
    const line = command.join(' ')
    this.calls.push(line)
    return line === 'podman machine inspect' && this.state.machine !== undefined
  }
}

function problemsOn(workstation: Workstation): string[] {
  return [...check(workstation)]
    .filter((finding) => finding.isProblem)
    .map((finding) => finding.message)
}

/** Runs main, and captures what it printed. */
function run(
  workstation: Workstation,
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

describe('the Node version', () => {
  it('is fine when it matches .nvmrc exactly', () => {
    const workstation = new FakeWorkstation({ machine: podmanMachine() })

    expect(problemsOn(workstation)).toEqual([])
  })

  it.each(['24.0.0', '26.12.0', '26.12.2', '26.13.0', '27.0.0'])(
    'is a problem at %s, which differs from .nvmrc',
    (nodeVersion) => {
      const workstation = new FakeWorkstation({
        nodeVersion,
        machine: podmanMachine(),
      })

      expect(problemsOn(workstation)).toEqual([
        `Node ${nodeVersion} is active, and this repository needs 26.12.1, from .nvmrc.`,
      ])
    },
  )
})

describe('the tools', () => {
  it('has no problems on a ready workstation', () => {
    const workstation = new FakeWorkstation({ machine: podmanMachine() })

    expect(problemsOn(workstation)).toEqual([])
  })

  it.each(EVERY_TOOL)('reports %s when it is missing', (tool) => {
    const problems = problemsOn(new FakeWorkstation({ commands: [] }))

    expect(problems).toContain(`${tool} is unavailable`)
  })

  it('reports only the tools that are missing', () => {
    const workstation = new FakeWorkstation({
      commands: ALL_BUT_GH,
      machine: podmanMachine(),
    })

    expect(problemsOn(workstation)).toEqual(['gh is unavailable'])
  })
})

describe('the Podman machine', () => {
  it('is fine with exactly enough memory', () => {
    const workstation = new FakeWorkstation({ machine: podmanMachine(4096) })

    expect(problemsOn(workstation)).toEqual([])
  })

  it('gives a stopped machine with too little memory the command', () => {
    const workstation = new FakeWorkstation({ machine: podmanMachine(2048) })

    expect(problemsOn(workstation)).toEqual([
      'The Podman machine has 2048 MiB of memory, and needs 4096. Give it more with: podman machine set --memory 4096',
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

  it('gives a missing machine the command to create it', () => {
    expect(problemsOn(new FakeWorkstation())).toEqual([
      "There's no Podman machine. Create one with: podman machine init --memory 4096",
    ])
  })

  it('reports missing Podman once, and never runs it', () => {
    const workstation = new FakeWorkstation({ commands: ['gh'] })

    expect(
      problemsOn(workstation).filter((problem) =>
        problem.toLowerCase().includes('podman'),
      ),
    ).toEqual(['podman is unavailable'])
    expect(workstation.calls).toEqual([])
  })

  it('needs no machine for a podman symlink to Docker', () => {
    const workstation = new FakeWorkstation({
      podmanVersion: 'Docker version 29.0.0',
    })

    expect(problemsOn(workstation)).toEqual([])
  })

  it('needs no machine on Linux', () => {
    const workstation = new FakeWorkstation({ operatingSystem: 'linux' })

    expect(problemsOn(workstation)).toEqual([])
    expect(workstation.calls).toEqual([])
  })

  it('only reads the machine', () => {
    const workstation = new FakeWorkstation({ machine: podmanMachine(2048) })

    problemsOn(workstation)

    expect(new Set(workstation.calls)).toEqual(
      new Set(['podman --version', 'podman machine inspect']),
    )
  })
})

describe('main', () => {
  it('says so on a ready workstation, and exits zero', () => {
    const result = run(new FakeWorkstation({ machine: podmanMachine() }))

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Node 26.12.1 is active')
    expect(result.stdout).toContain('gh is available')
    expect(result.stdout).toContain('The Podman machine has enough memory')
    expect(result.stdout).toContain('No problems found')
    expect(result.stderr).toBe('')
  })

  it('prints nothing with --quiet on a ready workstation', () => {
    const workstation = new FakeWorkstation({ machine: podmanMachine() })

    expect(run(workstation, '--quiet')).toEqual({
      exitCode: 0,
      stdout: '',
      stderr: '',
    })
  })

  it('prints a problem among the rest, and exits nonzero', () => {
    const result = run(
      new FakeWorkstation({ commands: ALL_BUT_GH, machine: podmanMachine() }),
    )

    expect(result.exitCode).toBe(1)
    expect(result.stdout).toContain('jq is available')
    expect(result.stdout).not.toContain('No problems found')
    expect(result.stderr).toContain('Problem: gh is unavailable')
  })

  it('prints only the problem with --quiet, and exits nonzero', () => {
    const result = run(
      new FakeWorkstation({ commands: ALL_BUT_GH, machine: podmanMachine() }),
      '--quiet',
    )

    expect(result.exitCode).toBe(1)
    expect(result.stdout).toBe('')
    expect(result.stderr).toContain('Problem: gh is unavailable')
    expect(result.stderr).toContain('CONTRIBUTING.md')
  })

  it('still reports too little Podman machine memory with --quiet', () => {
    const result = run(
      new FakeWorkstation({ machine: podmanMachine(2048) }),
      '--quiet',
    )

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('podman machine set --memory 4096')
  })

  it('names a failed command, and exits nonzero', () => {
    const result = run(
      new FakeWorkstation({ failingCommand: 'podman --version' }),
    )

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('podman --version')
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

describe('HostWorkstation', () => {
  const workstation = new HostWorkstation()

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

describe('the script', () => {
  it('runs directly on Node, with its types stripped', () => {
    const usage = execFileSync(process.execPath, [SCRIPT, '--help'], {
      encoding: 'utf8',
    })

    expect(usage).toContain('Usage:')
  })

  // It runs before anything is installed, so it can't import a package.
  it('imports only built-in modules', () => {
    const imports = [
      ...readFileSync(SCRIPT, 'utf8').matchAll(/^import .* from '(.+)'$/gm),
    ].map((match) => match[1])

    expect(imports.length).toBeGreaterThan(0)
    expect(imports.filter((name) => !name?.startsWith('node:'))).toEqual([])
  })
})
