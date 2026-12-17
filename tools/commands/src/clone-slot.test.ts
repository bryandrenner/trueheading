import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  CLONE_FILE,
  cloneFileText,
  parseCloneFile,
  portInSlot,
  postgresVolumeOf,
  readCloneSlot,
} from './clone-slot.ts'

describe('a slot', () => {
  it('keeps the ports and the volume that the AppHost names, in slot 0', () => {
    expect(portInSlot(0, 8025)).toBe(8025)
    expect(postgresVolumeOf(0)).toBe('b2c-starter-postgres-data')
  })

  // The same values as CloneSlotTests.cs, in apps/app-host-tests, so that the two
  // stay in step.
  it('moves each port, and has a volume of its own, in a later slot', () => {
    expect(portInSlot(2, 7200)).toBe(7220)
    expect(portInSlot(2, 8025)).toBe(8045)
    expect(postgresVolumeOf(2)).toBe('b2c-starter-2-postgres-data')
  })
})

describe('a clone file', () => {
  it('holds the slot it was written with', () => {
    expect(parseCloneFile(cloneFileText(3))).toBe(3)
  })

  it.each([
    ['a slot past the last', '{ "slot": 10 }'],
    ['a negative slot', '{ "slot": -1 }'],
    ['a fraction', '{ "slot": 1.5 }'],
    ['text', '{ "slot": "1" }'],
    ['no slot', '{}'],
    ['what isn’t JSON', 'slot: 1'],
  ])('is refused with %s, naming the fix', (_, text) => {
    expect(() => parseCloneFile(text)).toThrow(
      'Give this clone one with: mise prep-host',
    )
  })
})

describe('reading a clone’s slot', () => {
  let root: string | undefined

  afterEach(() => {
    if (root !== undefined) {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('reads its file', () => {
    root = mkdtempSync(join(tmpdir(), 'clone-slot-'))
    writeFileSync(join(root, CLONE_FILE), cloneFileText(4))

    expect(readCloneSlot(root)).toBe(4)
  })

  it('is slot 0 without a file, as in CI', () => {
    root = mkdtempSync(join(tmpdir(), 'clone-slot-'))

    expect(readCloneSlot(root)).toBe(0)
  })
})
