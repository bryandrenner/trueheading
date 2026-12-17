/**
 * Gives this clone a slot on the workstation, unless it has one already, so that it runs
 * beside the workstation's other clones of the repository, with ports and databases of
 * its own (see clone-slot.ts). It writes the slot to the clone's `clone.local.json`, and
 * to a registry of the workstation's clones, in your config folder, so that no two have
 * the same slot. A clone whose folder is gone frees its slot. A copied clone, whose
 * file names another's slot, gets one of its own. With CI=true, it does nothing, since CI
 * runs one clone, in slot 0.
 *
 * `checkCloneSlot` checks it, without changing anything, for check-host.ts.
 *
 * Usage, from anywhere in the repository:
 *
 *     mise prep-host
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { type Finding, fine, problem } from './check-runner.ts'
import {
  CLONE_FILE,
  cloneFileText,
  isSlot,
  parseCloneFile,
  SLOT_COUNT,
} from './clone-slot.ts'
import {
  hostTerminal,
  isContinuousIntegration,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: prep-clone [--quiet]

Gives this clone a slot on the workstation, unless it has one, so that it runs beside
the workstation's other clones, with ports and databases of its own.

  --quiet  print only what it changes`

const PREP_HOST = 'mise prep-host'

/** What giving a slot reads and writes, which tests can replace. */
export interface CloneHost {
  /** This clone's root, through any links, as the registry records it. */
  readonly repositoryRoot: string
  /** The workstation's registry of clones and their slots. */
  readonly registryPath: string
  readonly isContinuousIntegration: boolean
  /** A file's text, or undefined if it's missing. */
  read(path: string): string | undefined
  /** Writes a file, creating its folder if it's missing. */
  write(path: string, text: string): void
  /** Whether a clone's folder is still there. */
  exists(path: string): boolean
}

/** Gives this clone a slot, if it needs one, and returns the process's exit code. */
export function main(
  args: readonly string[],
  host: CloneHost = hostOfThisProcess(),
  terminal: Terminal = hostTerminal,
): number {
  if (args[0] === '--help') {
    terminal.out(USAGE)
    return 0
  }
  const quiet = args[0] === '--quiet'
  if (args.length > (quiet ? 1 : 0)) {
    terminal.err(USAGE)
    return 2
  }
  if (host.isContinuousIntegration) {
    return 0
  }
  try {
    return prepare(host, quiet, terminal)
  } catch (error) {
    terminal.err(error instanceof Error ? error.message : String(error))
    return 1
  }
}

function prepare(host: CloneHost, quiet: boolean, terminal: Terminal): number {
  const recorded = recordedClones(host)
  const registry = liveClones(recorded, host)
  const gone = Object.keys(recorded).filter((path) => !(path in registry))
  if (gone.length > 0) {
    terminal.out(
      `==> Freed the slots of the clones whose folders are gone: ${gone.join(', ')}`,
    )
  }

  const own = readableOwnSlot(host)
  const holder = own === undefined ? undefined : holderOf(registry, own, host)
  if (own !== undefined && holder === undefined) {
    if (registry[host.repositoryRoot] !== own) {
      writeRegistry(host, { ...registry, [host.repositoryRoot]: own })
      terminal.out(`==> Recorded this clone's slot, ${String(own)}`)
    } else {
      if (gone.length > 0) {
        writeRegistry(host, registry)
      }
      if (!quiet) {
        terminal.out(`==> This clone has slot ${String(own)}`)
      }
    }
    return 0
  }

  const slot = freeSlot(registry, host)
  if (slot === undefined) {
    terminal.err(
      `Every one of the workstation's ${String(SLOT_COUNT)} slots is taken, by the clones at:\n${Object.keys(
        registry,
      )
        .map((path) => `  ${path}`)
        .join(
          '\n',
        )}\nDelete one that you no longer use, then run this again: ${PREP_HOST}`,
    )
    return 1
  }
  writeRegistry(host, { ...registry, [host.repositoryRoot]: slot })
  host.write(join(host.repositoryRoot, CLONE_FILE), cloneFileText(slot))
  terminal.out(
    holder === undefined
      ? `==> Gave this clone slot ${String(slot)}, so that it runs beside the workstation's other clones, with ports and databases of its own`
      : `==> Gave this clone slot ${String(slot)}, since the clone at ${holder} has slot ${String(own)}`,
  )
  return 0
}

/** Whether this clone has a slot that no other clone on the workstation has. */
export function checkCloneSlot(host: CloneHost): Finding {
  if (host.isContinuousIntegration) {
    return fine('CI runs one clone, in slot 0')
  }
  let own: number | undefined
  let registry: Registry
  try {
    own = ownSlot(host)
    registry = liveClones(recordedClones(host), host)
  } catch (error) {
    return problem(error instanceof Error ? error.message : String(error))
  }
  if (own === undefined) {
    return problem(
      `This clone has no slot on the workstation, so it would use another clone's ports and databases. Give it one with: ${PREP_HOST}`,
    )
  }
  const holder = holderOf(registry, own, host)
  return holder === undefined
    ? fine(`This clone has slot ${String(own)} on the workstation`)
    : problem(
        `The clone at ${holder} has this clone's slot, ${String(own)}. Give this one another with: ${PREP_HOST}`,
      )
}

/** Each clone that the registry records, by its folder, and its slot. */
type Registry = Readonly<Record<string, number>>

// As the registry has them, whatever their slots, or whether their folders are there.
function recordedClones(host: CloneHost): Readonly<Record<string, unknown>> {
  const text = host.read(host.registryPath)
  if (text === undefined) {
    return {}
  }
  let clones: unknown
  try {
    const parsed: unknown = JSON.parse(text)
    clones =
      typeof parsed === 'object' && parsed !== null && 'clones' in parsed
        ? parsed.clones
        : undefined
  } catch {
    clones = undefined
  }
  if (typeof clones !== 'object' || clones === null || Array.isArray(clones)) {
    throw new Error(
      `${host.registryPath} records no clones. Delete it, then run this again: ${PREP_HOST}`,
    )
  }
  return clones as Record<string, unknown>
}

// Leaving out each clone whose folder is gone, which frees its slot.
function liveClones(
  recorded: Readonly<Record<string, unknown>>,
  host: CloneHost,
): Registry {
  return Object.fromEntries(
    Object.entries(recorded).filter(
      (entry): entry is [string, number] =>
        isSlot(entry[1]) && host.exists(entry[0]),
    ),
  )
}

// Undefined when the clone's file is unreadable, so that giving it a slot replaces it.
function readableOwnSlot(host: CloneHost): number | undefined {
  try {
    return ownSlot(host)
  } catch {
    return undefined
  }
}

// Undefined when the clone has no file yet.
function ownSlot(host: CloneHost): number | undefined {
  const text = host.read(join(host.repositoryRoot, CLONE_FILE))
  return text === undefined ? undefined : parseCloneFile(text)
}

// Another clone with the slot, such as the one this clone was copied from.
function holderOf(
  registry: Registry,
  slot: number,
  host: CloneHost,
): string | undefined {
  return Object.entries(registry).find(
    ([path, held]) => held === slot && path !== host.repositoryRoot,
  )?.[0]
}

// This clone's slot in the registry, if no other has it, such as after its file was
// deleted, or else the lowest slot that no clone has.
function freeSlot(registry: Registry, host: CloneHost): number | undefined {
  const others = Object.entries(registry)
    .filter(([path]) => path !== host.repositoryRoot)
    .map(([, slot]) => slot)
  const recorded = registry[host.repositoryRoot]
  if (recorded !== undefined && !others.includes(recorded)) {
    return recorded
  }
  return Array.from({ length: SLOT_COUNT }, (_, slot) => slot).find(
    (slot) => !others.includes(slot),
  )
}

function writeRegistry(host: CloneHost, clones: Registry): void {
  host.write(host.registryPath, `${JSON.stringify({ clones }, null, 2)}\n`)
}

/** The clone that this script is in, and the workstation's registry, in its config folder. */
export function hostOfThisProcess(): CloneHost {
  const configHome =
    process.env['XDG_CONFIG_HOME'] ?? join(homedir(), '.config')
  return {
    repositoryRoot: realpathSync(
      fileURLToPath(new URL('../../../', import.meta.url)),
    ),
    registryPath: join(configHome, 'b2c-starter', 'clones.json'),
    isContinuousIntegration: isContinuousIntegration(),
    read: (path) => (existsSync(path) ? readFileSync(path, 'utf8') : undefined),
    write: (path, text) => {
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, text)
    },
    exists: (path) => existsSync(path),
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
