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

import { execFileSync, spawnSync } from 'node:child_process'
import { accessSync, constants, readFileSync, statSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { parseArgs } from 'node:util'

const USAGE = `Usage: machine-check [--quiet]

Reports whether this workstation has what the repository needs, without changing anything.

  --quiet  print only what's wrong, if anything`

// What process.platform is on macOS.
const MACOS = 'darwin'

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

/** One result of a check, written for the contributor. */
export interface Finding {
  readonly message: string
  readonly isProblem: boolean
}

/**
 * The host system, behind an interface that tests can replace.
 *
 * It only reads, so that a check can't change the workstation.
 */
export interface Workstation {
  operatingSystem(): string
  nodeVersion(): string
  requiredNodeVersion(): string
  hasCommand(command: string): boolean
  output(...command: readonly string[]): string
  succeeds(...command: readonly string[]): boolean
}

/** Where a report goes, which tests can replace. */
export interface Terminal {
  out(line: string): void
  err(line: string): void
}

/** Checks this workstation, and returns the process's exit code. */
export function main(
  args: readonly string[],
  workstation: Workstation = new HostWorkstation(),
  terminal: Terminal = hostTerminal,
): number {
  let options: { quiet: boolean; help: boolean }
  try {
    options = parseArguments(args)
  } catch (error) {
    terminal.err(`${errorMessage(error)}\n\n${USAGE}`)
    return 2
  }

  if (options.help) {
    terminal.out(USAGE)
    return 0
  }

  try {
    return report(check(workstation), options.quiet, terminal) ? 1 : 0
  } catch (error) {
    if (error instanceof CommandFailedError) {
      terminal.err(error.message)
      return 1
    }
    throw error
  }
}

/** Yields what it finds about each thing the repository needs. */
export function* check(workstation: Workstation): Generator<Finding> {
  yield checkNodeVersion(workstation)
  yield* checkTools(workstation)
  yield* checkPodmanMachine(workstation)
}

export class CommandFailedError extends Error {
  constructor(command: readonly string[]) {
    super(`This command failed: ${command.join(' ')}`)
    this.name = 'CommandFailedError'
  }
}

export class HostWorkstation implements Workstation {
  operatingSystem(): string {
    return process.platform
  }

  nodeVersion(): string {
    return process.versions.node
  }

  requiredNodeVersion(): string {
    const nvmrc = new URL('../../../.nvmrc', import.meta.url)
    return readFileSync(nvmrc, 'utf8').trim().replace(/^v/, '')
  }

  // Looks on the PATH, rather than running the command, so that this stays quick
  // enough to run at the head of every task graph.
  hasCommand(command: string): boolean {
    return (process.env['PATH'] ?? '')
      .split(delimiter)
      .filter((directory) => directory !== '')
      .some((directory) => isExecutableFile(join(directory, command)))
  }

  output(...command: readonly string[]): string {
    const [file, ...args] = command
    if (file === undefined) {
      throw new CommandFailedError(command)
    }
    try {
      return execFileSync(file, args, {
        encoding: 'utf8',
        stdio: ['inherit', 'pipe', 'inherit'],
      })
    } catch {
      throw new CommandFailedError(command)
    }
  }

  succeeds(...command: readonly string[]): boolean {
    const [file, ...args] = command
    if (file === undefined) {
      return false
    }
    return spawnSync(file, args, { stdio: 'ignore' }).status === 0
  }
}

export const hostTerminal: Terminal = {
  out: (line) => {
    console.log(line)
  },
  err: (line) => {
    console.error(line)
  },
}

function parseArguments(args: readonly string[]): {
  quiet: boolean
  help: boolean
} {
  const { values } = parseArgs({
    args: [...args],
    options: {
      quiet: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  })
  return { quiet: values.quiet, help: values.help }
}

/** Prints each finding as it arrives, and returns whether any was a problem. */
function report(
  findings: Iterable<Finding>,
  quiet: boolean,
  terminal: Terminal,
): boolean {
  let foundProblem = false
  for (const finding of findings) {
    if (finding.isProblem) {
      foundProblem = true
      terminal.err(`Problem: ${finding.message}`)
    } else if (!quiet) {
      terminal.out(`==> ${finding.message}`)
    }
  }

  if (foundProblem) {
    terminal.err('See One-time workstation setup, in CONTRIBUTING.md.')
  } else if (!quiet) {
    terminal.out('==> No problems found')
  }
  return foundProblem
}

function fine(message: string): Finding {
  return { message, isProblem: false }
}

function problem(message: string): Finding {
  return { message, isProblem: true }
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
  for (const command of TOOLS) {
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

function isExecutableFile(path: string): boolean {
  try {
    accessSync(path, constants.X_OK)
    return statSync(path).isFile()
  } catch {
    return false
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
