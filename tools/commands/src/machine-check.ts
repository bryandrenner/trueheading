/**
 * Reports whether this workstation has what the repository needs.
 *
 * Changes nothing, since there are too many reasonable ways to install each tool
 * for the repository to choose one. See CONTRIBUTING.md. Exits nonzero if it
 * finds a problem.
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

// `npm run ci` runs several containers at once, and the OpenTofu checks run out
// of memory in the virtual machine's default 2 GiB.
const PODMAN_MACHINE_MEMORY_MIB = 4096

// The command of each tool that the repository needs. python3 is for the scripts
// in commands/dev_loop/.
const TOOLS = [
  'podman',
  'dotnet',
  'tofu',
  'aws',
  'sops',
  'gh',
  'jq',
  'nx',
  'python3',
] as const

// CI's runners don't have these, and it has no use for them yet, since it runs
// OpenTofu in a container, and reads no secrets.
const TOOLS_THAT_CI_LACKS: readonly string[] = ['tofu', 'sops']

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
  yield checkNodeVersion(workstation)
  yield* checkTools(workstation)
  yield* checkPodmanMachine(workstation)
}

// Compares only the running version, however it was installed or selected. It's
// exact, down to the patch, so that workstations, CI, and images all build with
// the same Node.
function checkNodeVersion(workstation: Workstation): Finding {
  const running = workstation.nodeVersion()
  const required = workstation.requiredNodeVersion()
  return running === required
    ? fine(`Node ${running} is active`)
    : problem(
        `Node ${running} is active, and this repository needs ${required}, from .nvmrc.`,
      )
}

function* checkTools(workstation: Workstation): Generator<Finding> {
  const tools = workstation.isContinuousIntegration()
    ? TOOLS.filter((command) => !TOOLS_THAT_CI_LACKS.includes(command))
    : TOOLS
  for (const command of tools) {
    yield workstation.hasCommand(command)
      ? fine(`${command} is available`)
      : problem(`${command} is unavailable`)
  }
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
