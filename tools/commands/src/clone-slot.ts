/**
 * This clone's slot on the workstation, which lets clones of the repository run side by
 * side, each with its own ports and databases. `mise prep-host` gives each clone a slot
 * that no other clone on the workstation has, and records it in the clone's
 * `clone.local.json`, which git ignores (see prep-clone.ts).
 *
 * Slot 0 has the ports and the volume that the AppHost names. Each slot after it adds
 * `PORT_STRIDE` to each of those ports, and has a volume of its own.
 * apps/app-host/CloneSlot.cs does the same arithmetic, so change both together.
 *
 * Without the file, as in CI, which runs one clone, a clone is in slot 0. `mise start`
 * checks for it first, through check-host.ts.
 *
 * This runs before any packages are installed, and in the end-to-end tests, so it imports
 * only Node's built-in modules.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** The file, at the clone's root, that holds its slot. */
export const CLONE_FILE = 'clone.local.json'

/** How many clones can run side by side on one workstation. */
export const SLOT_COUNT = 10

/**
 * How far apart two slots' ports are. The AppHost's fixed ports are at least 100 apart,
 * such as the API's 7100 and the web client's 7200, so ten slots never overlap.
 */
export const PORT_STRIDE = 10

/** The slot of the clone at `repositoryRoot`, or 0 if it has none yet. */
export function readCloneSlot(repositoryRoot: string): number {
  const text = readTextIfAny(join(repositoryRoot, CLONE_FILE))
  return text === undefined ? 0 : parseCloneFile(text)
}

/**
 * The slot in a clone file's text.
 *
 * @throws If it holds no slot from 0 to `SLOT_COUNT - 1`.
 */
export function parseCloneFile(text: string): number {
  let slot: unknown
  try {
    const parsed: unknown = JSON.parse(text)
    slot =
      typeof parsed === 'object' && parsed !== null && 'slot' in parsed
        ? parsed.slot
        : undefined
  } catch {
    slot = undefined
  }
  if (!isSlot(slot)) {
    throw new Error(
      `${CLONE_FILE} holds no slot from 0 to ${String(SLOT_COUNT - 1)}. Give this clone one with: mise prep-host`,
    )
  }
  return slot
}

/** What a clone file holds for `slot`. */
export function cloneFileText(slot: number): string {
  return `${JSON.stringify({ slot }, null, 2)}\n`
}

export function isSlot(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value < SLOT_COUNT
  )
}

/** Where a port of slot 0, such as Mailpit's 8025, is in `slot`. */
export function portInSlot(slot: number, slotZeroPort: number): number {
  return slotZeroPort + slot * PORT_STRIDE
}

/** The Podman volume that holds PostgreSQL's data for the clone in `slot`. */
export function postgresVolumeOf(slot: number): string {
  return slot === 0
    ? 'b2c-starter-postgres-data'
    : `b2c-starter-${String(slot)}-postgres-data`
}

function readTextIfAny(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8')
  } catch (error) {
    if (isMissingFile(error)) {
      return undefined
    }
    throw error
  }
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}
