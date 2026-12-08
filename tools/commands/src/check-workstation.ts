/**
 * Reports whether the workstation has what mise doesn't install, changing
 * nothing: Podman, and on macOS, its virtual machine, with enough memory. mise
 * installs every other tool, before any task runs, but not Podman, which needs a
 * virtual machine on macOS, and a system service on Linux. Each problem names its
 * fix. Exits nonzero if it finds a problem.
 *
 * Only macOS is tested, through use.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 *
 * Usage, from anywhere in the repository:
 *
 *     mise check-workstation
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

const USAGE = `Usage: check-workstation [--quiet]

Reports whether the workstation has the tools that mise doesn't install, without
changing anything.

  --quiet  print only what's wrong, if anything`

// `CI=true mise verify` runs several containers at once, and the OpenTofu checks run out
// of memory in the virtual machine's default 2 GiB.
const PODMAN_MACHINE_MEMORY_MIB = 4096

/** What checking Podman asks of the workstation. */
export type PodmanWorkstation = Pick<
  Workstation,
  'operatingSystem' | 'hasCommand' | 'output' | 'succeeds'
>

/** Checks the workstation, and returns the process's exit code. */
export function main(
  args: readonly string[],
  workstation: PodmanWorkstation = new HostWorkstation(),
  terminal: Terminal = hostTerminal,
): number {
  return runCheck(
    { usage: USAGE, findings: () => checkPodman(workstation) },
    args,
    terminal,
  )
}

/**
 * Yields what it finds about Podman, and returns whether it's set up to run
 * containers, once its runtime is running.
 */
export function* checkPodman(
  workstation: PodmanWorkstation,
): Generator<Finding, boolean> {
  if (!workstation.hasCommand('podman')) {
    yield problem(
      'podman is unavailable. Install it as One-time workstation setup, in CONTRIBUTING.md, describes.',
    )
    return false
  }

  // On Linux, Podman runs containers without a virtual machine.
  if (workstation.operatingSystem() !== MACOS) {
    return true
  }
  if (!isPodman(workstation)) {
    yield fine(
      "podman is another runtime, so there's no Podman machine to check",
    )
    return true
  }
  if (!workstation.succeeds('podman', 'machine', 'inspect')) {
    yield problem(
      `There's no Podman machine. Create one with: podman machine init --memory ${String(PODMAN_MACHINE_MEMORY_MIB)}`,
    )
    return false
  }
  yield checkMachineMemory(workstation)
  return true
}

// Docker Engine, through a `podman` symlink, has no machine to check.
function isPodman(workstation: PodmanWorkstation): boolean {
  return workstation.output('podman', '--version').startsWith('podman')
}

// It reads the machine's configuration, which works while the machine is
// stopped.
function checkMachineMemory(workstation: PodmanWorkstation): Finding {
  const [machine] = JSON.parse(
    workstation.output('podman', 'machine', 'inspect'),
  ) as readonly PodmanMachine[]
  if (machine === undefined) {
    throw new CommandFailedError(['podman', 'machine', 'inspect'])
  }

  const memoryMib = machine.Resources.Memory
  return memoryMib >= PODMAN_MACHINE_MEMORY_MIB
    ? fine('The Podman machine has enough memory')
    : problem(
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
