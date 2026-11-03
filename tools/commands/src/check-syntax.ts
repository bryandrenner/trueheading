/**
 * Reports each file that doesn't parse, changing nothing.
 *
 * Formatters parse every file they check, so this reuses them, ignoring whether a
 * file is formatted, since the commit hook formats it. Shell scripts have no
 * formatter here, so this parses those with Bash.
 *
 * Usage, from the repository's root, through Nx:
 *
 *     npx nx check-syntax workspace
 */

import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, globSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CommandFailedError,
  hostTerminal,
  type Terminal,
} from './workstation.ts'

// A formatter's exit code when a file only isn't formatted, rather than when one
// doesn't parse, which is 2 for each. See https://prettier.io/docs/cli#exit-codes.
export const PRETTIER_UNFORMATTED = 1
export const TOFU_UNFORMATTED = 3

// CSharpier exits 1 either way, so only its message tells them apart. Its version
// is pinned in dotnet-tools.json, and a test of this script runs against that
// wording, so recheck it when upgrading CSharpier.
export const CSHARPIER_SYNTAX_ERROR = 'due to syntax errors'

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

/** The repository's parsers, behind an interface that tests can replace. */
export interface Parsers {
  /** Leaves the command's report on the terminal, and returns its exit code. */
  run(command: readonly string[]): number
  /** Returns everything that the command printed, whatever its exit code. */
  output(command: readonly string[]): string
  shellScripts(): readonly string[]
  deployableConfigurations(): readonly string[]
}

/** Checks the repository, and returns the process's exit code. */
export function main(
  parsers: Parsers = new RepositoryParsers(REPOSITORY_ROOT),
  terminal: Terminal = hostTerminal,
): number {
  try {
    // Runs them all, rather than stopping at the first failure, to report every
    // kind of file that doesn't parse.
    const passed = [
      prettierFilesParse(parsers, terminal),
      tofuFilesParse(parsers, terminal),
      csharpFilesParse(parsers, terminal),
      shellFilesParse(parsers, terminal),
    ]
    return passed.every(Boolean) ? 0 : 1
  } catch (error) {
    if (error instanceof CommandFailedError) {
      terminal.err(`Couldn't check syntax: ${error.message}`)
      return 1
    }
    throw error
  }
}

/** Runs each file through a parser that a repository's root configures. */
export class RepositoryParsers implements Parsers {
  private readonly root: string

  constructor(root: string) {
    this.root = root
  }

  run(command: readonly string[]): number {
    const [file, ...args] = command
    const result = spawnSync(file ?? '', args, {
      cwd: this.root,
      stdio: 'inherit',
    })
    if (result.error !== undefined) {
      throw new CommandFailedError(command)
    }
    return result.status ?? 1
  }

  output(command: readonly string[]): string {
    const [file, ...args] = command
    const result = spawnSync(file ?? '', args, {
      cwd: this.root,
      encoding: 'utf8',
    })
    if (result.error !== undefined) {
      throw new CommandFailedError(command)
    }
    return `${result.stdout}\n${result.stderr}`
  }

  // Lists the files that git tracks or would, skipping any deleted.
  shellScripts(): readonly string[] {
    const command = [
      'ls-files',
      '--cached',
      '--others',
      '--exclude-standard',
      '*.sh',
    ]
    let listing: string
    try {
      listing = execFileSync('git', command, {
        cwd: this.root,
        encoding: 'utf8',
      })
    } catch {
      throw new CommandFailedError(['git', ...command])
    }
    return listing
      .split('\n')
      .filter((path) => path !== '' && existsSync(join(this.root, path)))
  }

  deployableConfigurations(): readonly string[] {
    return globSync('apps/*/infra', { cwd: this.root }).sort()
  }
}

function prettierFilesParse(parsers: Parsers, terminal: Terminal): boolean {
  const exitCode = announced(
    ['npx', 'prettier', '--check', '.', '--log-level=error'],
    parsers,
    terminal,
  )
  return exitCode === 0 || exitCode === PRETTIER_UNFORMATTED
}

// Each deployable's configuration by name, rather than all of `apps`, since
// `-recursive` would also descend into each project's `node_modules`.
function tofuFilesParse(parsers: Parsers, terminal: Terminal): boolean {
  const exitCode = announced(
    [
      'tofu',
      'fmt',
      '-check',
      '-list=false',
      '-recursive',
      'infra',
      ...parsers.deployableConfigurations(),
    ],
    parsers,
    terminal,
  )
  return exitCode === 0 || exitCode === TOFU_UNFORMATTED
}

function csharpFilesParse(parsers: Parsers, terminal: Terminal): boolean {
  const errors = parsers
    .output(['dotnet', 'csharpier', 'check', '.'])
    .split('\n')
    .filter(
      (line) =>
        line.includes(CSHARPIER_SYNTAX_ERROR) || line.includes('error CS'),
    )
  for (const line of errors) {
    terminal.err(line)
  }
  return errors.length === 0
}

function shellFilesParse(parsers: Parsers, terminal: Terminal): boolean {
  let passed = true
  for (const path of parsers.shellScripts()) {
    if (announced(['bash', '-n', path], parsers, terminal) !== 0) {
      passed = false
    }
  }
  return passed
}

function announced(
  command: readonly string[],
  parsers: Parsers,
  terminal: Terminal,
): number {
  terminal.out(`==> ${command.join(' ')}`)
  return parsers.run(command)
}

if (import.meta.main) {
  process.exitCode = main()
}
