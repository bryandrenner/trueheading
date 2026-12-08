/**
 * Deletes everything that `mise clean` deletes, and every fetched dependency,
 * once you confirm, then lists the ignored files that remain, for you to delete
 * by hand if you choose. Those include your local configs and secrets, such as
 * `.env` and `envs/<name>/workstation-secrets.enc.yaml`, which it never
 * deletes, since they can hold values that you can't make again. With `CI` as
 * `true`, it doesn't ask.
 *
 * It may run once the packages are gone, such as a second time, so it imports
 * only Node's built-in modules.
 *
 * Usage, from anywhere in the repository:
 *
 *     mise nuke
 */

import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  type Ask,
  askOnTerminal,
  hostTerminal,
  isContinuousIntegration,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: nuke

Deletes the build output, the caches, and every fetched dependency, once you confirm, then lists what Git still ignores, such as your local configs and secrets, which it never deletes.`

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

/** What you type to confirm. */
export const CONFIRMATION = 'nuke'

// `mise clean` runs Nx, so it can't run without it.
const NX = 'node_modules/.bin/nx'

/** The links that mise's VS Code extension makes to mise's tools, and makes again. */
export const MISE_TOOLS_FOR_VS_CODE = '.vscode/mise-tools'

/** What nuking touches, which tests can replace. */
export interface NukeHost {
  readonly isContinuousIntegration: boolean
  readonly ask: Ask
  /** Whether a path exists, from the repository's root. */
  exists(path: string): boolean
  /** Runs a mise task, connected to the terminal, and returns its exit code. */
  runTask(task: string): number
  /** Deletes a path, from the repository's root, if it exists. */
  remove(path: string): void
  /** The untracked paths that Git ignores, with a folder that's ignored whole as one path, ending in `/`. */
  ignored(): readonly string[]
}

/** Nukes the checkout, and returns the process's exit code. */
export function main(
  args: readonly string[],
  loadHost: () => NukeHost = hostOfThisProcess,
  terminal: Terminal = hostTerminal,
): number {
  if (args.length === 1 && args[0] === '--help') {
    terminal.out(USAGE)
    return 0
  }
  if (args.length > 0) {
    terminal.err(USAGE)
    return 2
  }

  const host = loadHost()
  if (!host.isContinuousIntegration && !confirmed(host.ask, terminal)) {
    return 1
  }

  const cleaning = host.exists(NX)
  if (cleaning) {
    const cleaned = host.runTask('clean')
    if (cleaned !== 0) {
      return cleaned
    }
  } else {
    terminal.err(
      "Warning: Nx isn't installed, so this skips `mise clean`, which runs it, and leaves the build output. To delete that too, run: mise prep-deps, then mise nuke",
    )
  }

  const deleted = host.runTask('delete-deps')
  if (deleted !== 0) {
    return deleted
  }
  host.remove(MISE_TOOLS_FOR_VS_CODE)
  terminal.out(
    cleaning
      ? '==> Deleted the build output, the caches, and the dependencies'
      : '==> Deleted the dependencies',
  )

  listIgnored(withoutContentsOfListedFolders(host.ignored()), terminal)
  return 0
}

/**
 * Leaves out each path inside a folder that's also listed, since Git lists a
 * folder whose own `.gitignore` ignores everything in it, such as Husky's, and
 * then each file in it too.
 */
export function withoutContentsOfListedFolders(
  paths: readonly string[],
): readonly string[] {
  const folders = paths.filter((path) => path.endsWith('/'))
  return paths.filter(
    (path) =>
      !folders.some((folder) => path !== folder && path.startsWith(folder)),
  )
}

function confirmed(ask: Ask, terminal: Terminal): boolean {
  const answer = ask(
    `This deletes the build output, the caches, and every dependency in the checkout. Type ${CONFIRMATION} to continue: `,
  )
  if (answer?.trim() === CONFIRMATION) {
    return true
  }
  terminal.err('Cancelled, so nothing was deleted.')
  return false
}

function listIgnored(paths: readonly string[], terminal: Terminal): void {
  if (paths.length === 0) {
    terminal.out('==> Git ignores nothing else in the checkout')
    return
  }
  terminal.out(
    "==> Git still ignores these, which this leaves, since some, such as your local configs and secrets, can't be made again. Delete any that you choose by hand:",
  )
  for (const path of paths) {
    terminal.out(`  ${path}`)
  }
}

/** The repository that this script is in, and this process's terminal. */
export function hostOfThisProcess(): NukeHost {
  return {
    isContinuousIntegration: isContinuousIntegration(),
    ask: askOnTerminal,
    exists: (path) => existsSync(join(REPOSITORY_ROOT, path)),
    runTask: (task) =>
      spawnSync('mise', ['run', task], {
        cwd: REPOSITORY_ROOT,
        stdio: 'inherit',
      }).status ?? 1,
    remove: (path) => {
      rmSync(join(REPOSITORY_ROOT, path), { recursive: true, force: true })
    },
    ignored: () =>
      execFileSync(
        'git',
        [
          'ls-files',
          '--others',
          '--ignored',
          '--exclude-standard',
          '--directory',
        ],
        { cwd: REPOSITORY_ROOT, encoding: 'utf8' },
      )
        .split('\n')
        .filter((path) => path !== ''),
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
