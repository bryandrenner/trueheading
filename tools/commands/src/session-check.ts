/**
 * Reports whether the session is up for work that needs containers, changing
 * nothing: that Podman is installed, that its virtual machine exists and has
 * enough memory, on macOS, and that the container runtime is running. mise
 * installs every other tool, before any task runs, but not Podman, which needs a
 * virtual machine on macOS, and a system service on Linux. Exits nonzero if it
 * finds a problem.
 *
 * Only macOS is tested, through use.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 *
 * Usage, from anywhere in the repository:
 *
 *     nx session-check commands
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

const USAGE = `Usage: session-check [--quiet]

Reports whether the session is up for work that needs containers, without changing anything.

  --quiet  print only what's wrong, if anything`

// `CI=true mise verify` runs several containers at once, and the OpenTofu checks run out
// of memory in the virtual machine's default 2 GiB.
const PODMAN_MACHINE_MEMORY_MIB = 4096

/** What this asks of the workstation. */
export type SessionWorkstation = Pick<
  Workstation,
  'operatingSystem' | 'hasCommand' | 'output' | 'succeeds'
>

/** Checks the session, and returns the process's exit code. */
export function main(
  args: readonly string[],
  workstation: SessionWorkstation = new HostWorkstation(),
  terminal: Terminal = hostTerminal,
): number {
  return runCheck(
    { usage: USAGE, findings: () => check(workstation) },
    args,
    terminal,
  )
}

/** Yields what it finds about each thing that a session needs up. */
export function* check(workstation: SessionWorkstation): Generator<Finding> {
  if (!workstation.hasCommand('podman')) {
    yield problem(
      'podman is unavailable. Install it as One-time workstation setup, in CONTRIBUTING.md, describes.',
    )
    return
  }

  // On Linux, Podman runs containers without a virtual machine.
  if (workstation.operatingSystem() === MACOS) {
    if (!isPodman(workstation)) {
      yield fine(
        "podman is another runtime, so there's no Podman machine to check",
      )
    } else if (!workstation.succeeds('podman', 'machine', 'inspect')) {
      yield problem(
        `There's no Podman machine. Create one with: podman machine init --memory ${String(PODMAN_MACHINE_MEMORY_MIB)}`,
      )
      // Without a machine, the runtime can't be running, and starting it can't help.
      return
    } else {
      yield checkMachineMemory(workstation)
    }
  }

  yield checkContainerRuntime(workstation)
}

// Docker Engine, through a `podman` symlink, has no machine to check.
function isPodman(workstation: SessionWorkstation): boolean {
  return workstation.output('podman', '--version').startsWith('podman')
}

// It reads the machine's configuration, which works while the machine is
// stopped.
function checkMachineMemory(workstation: SessionWorkstation): Finding {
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

// `podman info` has to reach the runtime, so it fails while a Podman machine is
// stopped. So does `docker info`, through a `podman` symlink.
function checkContainerRuntime(workstation: SessionWorkstation): Finding {
  return workstation.succeeds('podman', 'info')
    ? fine('The container runtime is running')
    : problem(
        "The container runtime isn't running. Start it with: mise session-up",
      )
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
