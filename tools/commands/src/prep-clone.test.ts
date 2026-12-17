import { describe, expect, it } from 'vitest'
import { CLONE_FILE, cloneFileText } from './clone-slot.ts'
import { checkCloneSlot, type CloneHost, main } from './prep-clone.ts'
import { runRecorded, type ScriptRun } from './support/recording-terminal.ts'

const ROOT = '/work/b2c-starter'
const OTHER = '/work/b2c-starter-2'
const GONE = '/old/b2c-starter'
const REGISTRY = '/home/config/b2c-starter/clones.json'
const OWN_FILE = `${ROOT}/${CLONE_FILE}`

/** A workstation's files, in memory, with the clones' folders that still exist. */
class FakeClones implements CloneHost {
  readonly repositoryRoot = ROOT
  readonly registryPath = REGISTRY
  readonly files = new Map<string, string>()
  readonly folders = new Set<string>([ROOT])
  readonly isContinuousIntegration: boolean

  constructor(isContinuousIntegration = false) {
    this.isContinuousIntegration = isContinuousIntegration
  }

  read(path: string): string | undefined {
    return this.files.get(path)
  }

  write(path: string, text: string): void {
    this.files.set(path, text)
  }

  exists(path: string): boolean {
    return this.folders.has(path)
  }

  /** Records the clones in the registry, and makes each folder but the gone one. */
  register(clones: Record<string, number>): this {
    this.files.set(REGISTRY, JSON.stringify({ clones }))
    for (const path of Object.keys(clones)) {
      if (path !== GONE) {
        this.folders.add(path)
      }
    }
    return this
  }

  giveOwnFile(slot: number): this {
    this.files.set(OWN_FILE, cloneFileText(slot))
    return this
  }

  registered(): Record<string, number> {
    const text = this.files.get(REGISTRY)
    return text === undefined
      ? {}
      : (JSON.parse(text) as { clones: Record<string, number> }).clones
  }
}

function run(host: FakeClones, ...args: string[]): ScriptRun {
  return runRecorded((terminal) => main(args, host, terminal))
}

describe('giving a slot', () => {
  it('gives the first clone on the workstation slot 0', () => {
    const host = new FakeClones()

    const result = run(host, '--quiet')

    expect(result.exitCode).toBe(0)
    expect(host.read(OWN_FILE)).toBe(cloneFileText(0))
    expect(host.registered()).toEqual({ [ROOT]: 0 })
    expect(result.stdout).toMatch(/^==> Gave this clone slot 0/)
  })

  it('gives another clone the lowest slot that no clone has', () => {
    const host = new FakeClones().register({ [OTHER]: 0, '/work/third': 2 })

    run(host)

    expect(host.read(OWN_FILE)).toBe(cloneFileText(1))
    expect(host.registered()).toEqual({
      [OTHER]: 0,
      '/work/third': 2,
      [ROOT]: 1,
    })
  })

  it('frees the slot of a clone whose folder is gone', () => {
    const host = new FakeClones().register({ [GONE]: 0 })

    run(host)

    expect(host.read(OWN_FILE)).toBe(cloneFileText(0))
    expect(host.registered()).toEqual({ [ROOT]: 0 })
  })

  it('forgets a clone whose folder is gone, once this clone has its slot', () => {
    const host = new FakeClones()
      .register({ [ROOT]: 0, [GONE]: 1 })
      .giveOwnFile(0)

    const result = run(host, '--quiet')

    expect(host.registered()).toEqual({ [ROOT]: 0 })
    expect(result.stdout).toBe(
      `==> Freed the slots of the clones whose folders are gone: ${GONE}`,
    )
  })

  it('changes nothing, and quietly prints nothing, once the clone has its slot', () => {
    const host = new FakeClones().register({ [ROOT]: 3 }).giveOwnFile(3)
    const before = new Map(host.files)

    const result = run(host, '--quiet')

    expect(result).toEqual({ exitCode: 0, stdout: '', stderr: '' })
    expect(host.files).toEqual(before)
  })

  it('says which slot the clone has, unless quiet', () => {
    const host = new FakeClones().register({ [ROOT]: 3 }).giveOwnFile(3)

    expect(run(host).stdout).toBe('==> This clone has slot 3')
  })

  it('records the slot of a clone that the registry is missing', () => {
    const host = new FakeClones().register({ [OTHER]: 0 }).giveOwnFile(4)

    const result = run(host, '--quiet')

    expect(host.read(OWN_FILE)).toBe(cloneFileText(4))
    expect(host.registered()).toEqual({ [OTHER]: 0, [ROOT]: 4 })
    expect(result.stdout).toBe("==> Recorded this clone's slot, 4")
  })

  it('gives a copied clone, whose file names another’s slot, one of its own', () => {
    const host = new FakeClones().register({ [OTHER]: 0 }).giveOwnFile(0)

    const result = run(host, '--quiet')

    expect(host.read(OWN_FILE)).toBe(cloneFileText(1))
    expect(result.stdout).toBe(
      `==> Gave this clone slot 1, since the clone at ${OTHER} has slot 0`,
    )
  })

  it('gives a clone whose file was deleted its slot back', () => {
    const host = new FakeClones().register({ [OTHER]: 0, [ROOT]: 5 })

    run(host)

    expect(host.read(OWN_FILE)).toBe(cloneFileText(5))
  })

  it('replaces a file that holds no slot', () => {
    const host = new FakeClones()
    host.files.set(OWN_FILE, '{}')

    expect(run(host).exitCode).toBe(0)
    expect(host.read(OWN_FILE)).toBe(cloneFileText(0))
  })

  it('fails once every slot is taken, naming the clones', () => {
    const clones = Object.fromEntries(
      Array.from({ length: 10 }, (_, slot) => [
        `/work/clone-${String(slot)}`,
        slot,
      ]),
    )
    const host = new FakeClones().register(clones)

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('/work/clone-9')
    expect(host.read(OWN_FILE)).toBeUndefined()
  })

  it.each([
    ['isn’t JSON', '{'],
    ['records no clones', '{ "clones": [] }'],
  ])('fails on a registry that %s, naming it', (_, text) => {
    const host = new FakeClones()
    host.files.set(REGISTRY, text)

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain(REGISTRY)
  })

  it('does nothing in CI, which runs one clone', () => {
    const host = new FakeClones(true)

    expect(run(host)).toEqual({ exitCode: 0, stdout: '', stderr: '' })
    expect(host.files.size).toBe(0)
  })

  it('refuses an argument it doesn’t know', () => {
    expect(run(new FakeClones(), '--loud').exitCode).toBe(2)
  })
})

describe('checking the slot', () => {
  it('is fine once the clone has a slot that no other clone has', () => {
    const host = new FakeClones()
      .register({ [ROOT]: 1, [OTHER]: 0 })
      .giveOwnFile(1)

    expect(checkCloneSlot(host).isProblem).toBe(false)
  })

  it('names mise prep-host when the clone has no slot', () => {
    expect(checkCloneSlot(new FakeClones())).toEqual({
      isProblem: true,
      message:
        "This clone has no slot on the workstation, so it would use another clone's ports and databases. Give it one with: mise prep-host",
    })
  })

  it('names the clone that has its slot', () => {
    const host = new FakeClones().register({ [OTHER]: 0 }).giveOwnFile(0)

    expect(checkCloneSlot(host)).toEqual({
      isProblem: true,
      message: `The clone at ${OTHER} has this clone's slot, 0. Give this one another with: mise prep-host`,
    })
  })

  it('names mise prep-host when the file holds no slot', () => {
    const host = new FakeClones()
    host.files.set(OWN_FILE, '{}')

    expect(checkCloneSlot(host).message).toContain('mise prep-host')
  })

  it('is fine in CI, without a slot', () => {
    expect(checkCloneSlot(new FakeClones(true)).isProblem).toBe(false)
  })
})
