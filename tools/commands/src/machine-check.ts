/**
 * Reports whether this workstation has what the repository needs.
 *
 * Changes nothing. mise installs the tools, at the versions in mise.toml and
 * global.json, and this checks that it has, and that each tool's commands on the
 * PATH are mise's. See CONTRIBUTING.md. Exits nonzero if it finds a problem.
 *
 * Only macOS is tested, through use.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 *
 * Usage, from anywhere in the repository:
 *
 *     just machine-check
 *     just machine-check --quiet
 */

import { fine, type Finding, problem, runCheck } from './check-runner.ts'
import {
  CommandFailedError,
  HostWorkstation,
  hostTerminal,
  MACOS,
  type Terminal,
  type Workstation,
} from './workstation.ts'

const USAGE = `Usage: machine-check [--quiet]

Reports whether this workstation has what the repository needs, without changing anything.

  --quiet  print only what's wrong, if anything`

// `CI=true just verify` runs several containers at once, and the OpenTofu checks run out
// of memory in the virtual machine's default 2 GiB.
const PODMAN_MACHINE_MEMORY_MIB = 4096

// The commands that mise doesn't install. mise installs the rest.
const TOOLS = ['mise', 'podman'] as const

/** Checks this workstation, and returns the process's exit code. */
export function main(
  args: readonly string[],
  workstation: Workstation = new HostWorkstation(),
  terminal: Terminal = hostTerminal,
): number {
  return runCheck(
    {
      usage: USAGE,
      findings: () => check(workstation),
      afterProblems: 'See One-time workstation setup, in CONTRIBUTING.md.',
    },
    args,
    terminal,
  )
}

/** Yields what it finds about each thing the repository needs. */
export function* check(workstation: Workstation): Generator<Finding> {
  yield* checkTools(workstation)
  if (workstation.hasCommand('mise')) {
    yield* checkMiseTools(workstation)
  }
  yield* checkPodmanMachine(workstation)
}

function* checkTools(workstation: Workstation): Generator<Finding> {
  for (const command of TOOLS) {
    yield workstation.hasCommand(command)
      ? fine(`${command} is available`)
      : problem(`${command} is unavailable`)
  }
}

/** One version of a tool, as `mise ls --current --json` lists it. */
interface MiseToolVersion {
  readonly version: string
  readonly installed: boolean
}

function* checkMiseTools(workstation: Workstation): Generator<Finding> {
  let tools: Record<string, readonly MiseToolVersion[]>
  try {
    tools = JSON.parse(
      workstation.output('mise', 'ls', '--current', '--json'),
    ) as Record<string, readonly MiseToolVersion[]>
  } catch (error) {
    if (!(error instanceof CommandFailedError)) {
      throw error
    }
    // mise has already said why, such as that it doesn't trust mise.toml.
    yield problem(
      "mise can't read the repository's tool versions, as it says above. If it doesn't trust mise.toml, run: mise trust",
    )
    return
  }

  const missing = Object.entries(tools).flatMap(([tool, versions]) =>
    versions
      .filter((version) => !version.installed)
      .map((version) => `${tool} ${version.version}`),
  )
  if (missing.length > 0) {
    yield problem(
      `mise hasn't installed ${missing.join(', ')}. Install ${missing.length === 1 ? 'it' : 'them'} with: mise install`,
    )
    // Until it has, mise can't say where their commands are.
    return
  }
  yield fine('mise has installed every tool')

  yield checkCommandsAreMise(workstation)
}

// A command on the PATH is mise's if it's the one in a tool's directory, or if
// it's one of mise's shims, each of which is a link to mise itself.
function checkCommandsAreMise(workstation: Workstation): Finding {
  const shim = workstation.commandPath('mise')
  const others = workstation
    .output('mise', 'bin-paths')
    .split('\n')
    .filter((directory) => directory !== '')
    .flatMap((directory) => workstation.executablesIn(directory))
    .flatMap(({ name, path }) => {
      const found = workstation.commandPath(name)
      return found === path || found === shim
        ? []
        : [`${name} (${found ?? 'not on the PATH'})`]
    })

  return others.length === 0
    ? fine("Each tool's commands on the PATH are mise's")
    : problem(
        `These commands on the PATH aren't mise's: ${others.join(', ')}. Activate mise in your shell's profile, and put nothing that has them ahead of it on the PATH.`,
      )
}

function* checkPodmanMachine(workstation: Workstation): Generator<Finding> {
  // On Linux, Podman runs containers without a virtual machine.
  if (workstation.operatingSystem() !== MACOS) {
    return
  }

  // checkTools has already reported this.
  if (!workstation.hasCommand('podman')) {
    return
  }

  // Docker Engine, through a `podman` symlink, has no machine to check.
  if (!workstation.output('podman', '--version').startsWith('podman')) {
    yield fine(
      "podman is another runtime, so there's no Podman machine to check",
    )
    return
  }

  if (!workstation.succeeds('podman', 'machine', 'inspect')) {
    yield problem(
      `There's no Podman machine. Create one with: podman machine init --memory ${String(PODMAN_MACHINE_MEMORY_MIB)}`,
    )
    return
  }

  const [machine] = JSON.parse(
    workstation.output('podman', 'machine', 'inspect'),
  ) as readonly PodmanMachine[]
  if (machine === undefined) {
    throw new CommandFailedError(['podman', 'machine', 'inspect'])
  }

  const memoryMib = machine.Resources.Memory
  if (memoryMib >= PODMAN_MACHINE_MEMORY_MIB) {
    yield fine('The Podman machine has enough memory')
    return
  }

  yield problem(
    `The Podman machine has ${String(memoryMib)} MiB of memory, and needs ${String(PODMAN_MACHINE_MEMORY_MIB)}. ${howToAddMemory(machine.State)}`,
  )
}

/** The fields this reads of what `podman machine inspect` prints. */
interface PodmanMachine {
  readonly State: string
  readonly Resources: { readonly Memory: number }
}

function howToAddMemory(machineState: string): string {
  // Podman can change only a stopped machine's memory.
  const setMemory = `podman machine set --memory ${String(PODMAN_MACHINE_MEMORY_MIB)}`
  return machineState === 'stopped'
    ? `Give it more with: ${setMemory}`
    : `Give it more with this, which ends the containers in it: podman machine stop && ${setMemory} && podman machine start`
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
