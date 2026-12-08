/**
 * The host system, behind interfaces that tests can replace.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 */

import { execFileSync, spawnSync } from 'node:child_process'
import {
  accessSync,
  constants,
  readdirSync,
  readSync,
  realpathSync,
  statSync,
} from 'node:fs'
import { delimiter, join } from 'node:path'

/** What process.platform is on macOS. */
export const MACOS = 'darwin'

/** The workstation. It only reads, so that a check can't change it. */
export interface Workstation {
  operatingSystem(): string
  isContinuousIntegration(): boolean
  hasCommand(command: string): boolean
  /** Where the command that the PATH finds first really is, through any links. */
  commandPath(command: string): string | undefined
  /** Each executable file in a directory, and where it really is. */
  executablesIn(directory: string): readonly Executable[]
  output(...command: readonly string[]): string
  succeeds(...command: readonly string[]): boolean
}

export interface Executable {
  readonly name: string
  readonly path: string
}

/** Where a report goes, which tests can replace. */
export interface Terminal {
  out(line: string): void
  err(line: string): void
}

/**
 * Asks a question, and returns the line typed in answer, or undefined if the
 * input ends first.
 */
export type Ask = (question: string) => string | undefined

/**
 * Whether this runs in CI, which the dev-commands standard defines as `CI` equal
 * to `true`, as CI services set it. Any other value, such as `1`, isn't CI, so
 * a command that a contributor runs with it still prompts, and changes lockfiles.
 */
export function isContinuousIntegration(
  environment: NodeJS.ProcessEnv = process.env,
): boolean {
  return environment['CI'] === 'true'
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

  isContinuousIntegration(): boolean {
    return isContinuousIntegration()
  }

  // Looks on the PATH, rather than running the command, so that this stays quick
  // enough to run at the head of every task graph.
  hasCommand(command: string): boolean {
    return this.commandPath(command) !== undefined
  }

  commandPath(command: string): string | undefined {
    const found = (process.env['PATH'] ?? '')
      .split(delimiter)
      .filter((directory) => directory !== '')
      .map((directory) => join(directory, command))
      .find(isExecutableFile)
    return found === undefined ? undefined : realpathSync(found)
  }

  executablesIn(directory: string): readonly Executable[] {
    return readdirSync(directory)
      .map((name) => ({ name, path: join(directory, name) }))
      .filter(({ path }) => isExecutableFile(path))
      .map(({ name, path }) => ({ name, path: realpathSync(path) }))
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

/**
 * Asks on the terminal. The question goes to stderr, so that what a command
 * prints to stdout stays its own. It reads a byte at a time, synchronously, as
 * these scripts do everything else, so it stops at the end of the line, leaving
 * the rest of the input to whatever runs next.
 */
export const askOnTerminal: Ask = (question) => {
  process.stderr.write(question)
  const byte = Buffer.alloc(1)
  let line = ''
  for (;;) {
    let count: number
    try {
      count = readSync(0, byte, 0, 1, null)
    } catch (error) {
      // A nonblocking input has nothing yet, so this waits, rather than spins.
      if ((error as NodeJS.ErrnoException).code === 'EAGAIN') {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
        continue
      }
      throw error
    }
    if (count === 0) {
      return line === '' ? undefined : line
    }
    const character = byte.toString('utf8')
    if (character === '\n') {
      return line
    }
    line += character
  }
}

function isExecutableFile(path: string): boolean {
  try {
    accessSync(path, constants.X_OK)
    return statSync(path).isFile()
  } catch {
    return false
  }
}
