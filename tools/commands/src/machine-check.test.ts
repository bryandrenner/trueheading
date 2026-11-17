import { describe, expect, it } from 'vitest'
import { check, main } from './machine-check.ts'
import {
  CommandFailedError,
  type Executable,
  type Terminal,
  type Workstation,
} from './workstation.ts'

// Spelled out, rather than imported, so that dropping a tool fails.
const EVERY_TOOL = ['mise', 'podman']

const MISE = '/home/me/.local/bin/mise'
const NODE_BIN = '/home/me/.local/share/mise/installs/node/26.12.1/bin'
const TOFU_BIN = '/home/me/.local/share/mise/installs/opentofu/1.13.2'

interface MiseTool {
  version: string
  installed: boolean
}

const MISE_TOOLS: Record<string, MiseTool[]> = {
  node: [{ version: '26.12.1', installed: true }],
  opentofu: [{ version: '1.13.2', installed: true }],
}

// What each tool's directory holds.
const BIN_PATHS: Record<string, string[]> = {
  [NODE_BIN]: ['node', 'npm'],
  [TOFU_BIN]: ['tofu'],
}

// Where the PATH finds each command first, on a workstation with mise active.
const MISE_COMMANDS: Record<string, string> = {
  mise: MISE,
  podman: '/opt/homebrew/bin/podman',
  node: `${NODE_BIN}/node`,
  npm: `${NODE_BIN}/npm`,
  tofu: `${TOFU_BIN}/tofu`,
}

interface PodmanMachine {
  State: string
  Resources: { Memory: number }
}

function podmanMachine(memoryMib = 4096, state = 'stopped'): PodmanMachine {
  return { State: state, Resources: { Memory: memoryMib } }
}

interface WorkstationState {
  operatingSystem?: string
  isContinuousIntegration?: boolean
  commands?: readonly string[]
  /** Where the PATH finds a command, for each that differs from mise's. */
  commandPaths?: Record<string, string | undefined>
  miseTools?: Record<string, MiseTool[]>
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

  isContinuousIntegration(): boolean {
    return this.state.isContinuousIntegration ?? false
  }

  hasCommand(command: string): boolean {
    return (this.state.commands ?? EVERY_TOOL).includes(command)
  }

  commandPath(command: string): string | undefined {
    const paths = this.state.commandPaths ?? {}
    return command in paths ? paths[command] : MISE_COMMANDS[command]
  }

  executablesIn(directory: string): readonly Executable[] {
    return (BIN_PATHS[directory] ?? []).map((name) => ({
      name,
      path: `${directory}/${name}`,
    }))
  }

  output(...command: readonly string[]): string {
    const line = command.join(' ')
    this.calls.push(line)
    if (line === this.state.failingCommand) {
      throw new CommandFailedError(command)
    }
    if (line === 'mise ls --current --json') {
      return JSON.stringify(this.state.miseTools ?? MISE_TOOLS)
    }
    if (line === 'mise bin-paths') {
      return `${Object.keys(BIN_PATHS).join('\n')}\n`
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

describe('the tools', () => {
  it('has no problems on a ready workstation', () => {
    const workstation = new FakeWorkstation({ machine: podmanMachine() })

    expect(problemsOn(workstation)).toEqual([])
  })

  it.each(EVERY_TOOL)('reports %s when it is missing', (tool) => {
    const problems = problemsOn(new FakeWorkstation({ commands: [] }))

    expect(problems).toContain(`${tool} is unavailable`)
  })

  it("doesn't ask mise anything when it's missing", () => {
    const workstation = new FakeWorkstation({
      commands: ['podman'],
      machine: podmanMachine(),
    })

    expect(problemsOn(workstation)).toEqual(['mise is unavailable'])
    expect(workstation.calls.filter((call) => call.startsWith('mise'))).toEqual(
      [],
    )
  })
})

describe("mise's tools", () => {
  it('names each tool that mise has yet to install, and the command', () => {
    const workstation = new FakeWorkstation({
      machine: podmanMachine(),
      miseTools: {
        node: [{ version: '26.12.1', installed: true }],
        just: [{ version: '1.59.0', installed: false }],
        sops: [{ version: '3.13.3', installed: false }],
      },
    })

    expect(problemsOn(workstation)).toEqual([
      "mise hasn't installed just 1.59.0, sops 3.13.3. Install them with: mise install",
    ])
  })

  it("doesn't look for the commands of tools that mise has yet to install", () => {
    const workstation = new FakeWorkstation({
      machine: podmanMachine(),
      miseTools: { just: [{ version: '1.59.0', installed: false }] },
    })

    expect(problemsOn(workstation)).toEqual([
      "mise hasn't installed just 1.59.0. Install it with: mise install",
    ])
    expect(workstation.calls).not.toContain('mise bin-paths')
  })

  it("says to trust mise.toml when mise can't read it", () => {
    const workstation = new FakeWorkstation({
      machine: podmanMachine(),
      failingCommand: 'mise ls --current --json',
    })

    expect(problemsOn(workstation)).toEqual([
      "mise can't read the repository's tool versions, as it says above. If it doesn't trust mise.toml, run: mise trust",
    ])
  })

  it("names each command on the PATH that isn't mise's", () => {
    const workstation = new FakeWorkstation({
      machine: podmanMachine(),
      commandPaths: { tofu: '/usr/local/bin/tofu', npm: undefined },
    })

    expect(problemsOn(workstation)).toEqual([
      "These commands on the PATH aren't mise's: npm (not on the PATH), tofu (/usr/local/bin/tofu). Activate mise in your shell's profile, and put nothing that has them ahead of it on the PATH.",
    ])
  })

  it("accepts mise's shims, each a link to mise", () => {
    const workstation = new FakeWorkstation({
      machine: podmanMachine(),
      commandPaths: { node: MISE, npm: MISE, tofu: MISE },
    })

    expect(problemsOn(workstation)).toEqual([])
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
    const workstation = new FakeWorkstation({ commands: ['mise'] })

    expect(
      problemsOn(workstation).filter((problem) =>
        problem.toLowerCase().includes('podman'),
      ),
    ).toEqual(['podman is unavailable'])
    expect(
      workstation.calls.filter((call) => call.startsWith('podman')),
    ).toEqual([])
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
    expect(
      workstation.calls.filter((call) => call.startsWith('podman')),
    ).toEqual([])
  })

  it('only reads the machine', () => {
    const workstation = new FakeWorkstation({ machine: podmanMachine(2048) })

    problemsOn(workstation)

    expect(new Set(workstation.calls)).toEqual(
      new Set([
        'mise ls --current --json',
        'mise bin-paths',
        'podman --version',
        'podman machine inspect',
      ]),
    )
  })
})

describe('main', () => {
  it('says so on a ready workstation, and exits zero', () => {
    const result = run(new FakeWorkstation({ machine: podmanMachine() }))

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('mise is available')
    expect(result.stdout).toContain('mise has installed every tool')
    expect(result.stdout).toContain(
      "Each tool's commands on the PATH are mise's",
    )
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
      new FakeWorkstation({ commands: ['mise'], machine: podmanMachine() }),
    )

    expect(result.exitCode).toBe(1)
    expect(result.stdout).toContain('mise is available')
    expect(result.stdout).not.toContain('No problems found')
    expect(result.stderr).toContain('Problem: podman is unavailable')
  })

  it('prints only the problem with --quiet, and exits nonzero', () => {
    const result = run(
      new FakeWorkstation({ commands: ['mise'], machine: podmanMachine() }),
      '--quiet',
    )

    expect(result.exitCode).toBe(1)
    expect(result.stdout).toBe('')
    expect(result.stderr).toContain('Problem: podman is unavailable')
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
