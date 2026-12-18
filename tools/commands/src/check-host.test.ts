import { describe, expect, it } from 'vitest'
import { check, main } from './check-host.ts'
import { CLONE_FILE, cloneFileText } from './clone-slot.ts'
import type { CloneHost } from './prep-clone.ts'
import { runRecorded, type ScriptRun } from './support/recording-terminal.ts'

const CHECK_TRUST = 'dotnet dev-certs https --check --trust'

/** Records what would run, and answers as a workstation in a given state. */
class FakeWorkstation {
  readonly calls: string[] = []
  private readonly isTrusted: boolean
  private readonly system: string

  constructor(isTrusted = true, system = 'darwin') {
    this.isTrusted = isTrusted
    this.system = system
  }

  operatingSystem(): string {
    return this.system
  }

  succeeds(...command: readonly string[]): boolean {
    const line = command.join(' ')
    this.calls.push(line)
    if (line !== CHECK_TRUST) {
      throw new Error(`Unexpected command: ${line}`)
    }
    return this.isTrusted
  }
}

/** A clone that has slot 0, or no slot at all, alone on the workstation. */
function clone(hasSlot = true): CloneHost {
  const root = '/work/b2c-starter'
  return {
    repositoryRoot: root,
    registryPath: '/home/config/b2c-starter/clones.json',
    isContinuousIntegration: false,
    read: (path) =>
      hasSlot && path === `${root}/${CLONE_FILE}`
        ? cloneFileText(0)
        : undefined,
    write: () => {
      throw new Error('A check changes nothing.')
    },
    exists: (path) => path === root,
  }
}

function problems(workstation: FakeWorkstation, clones = clone()): string[] {
  return [...check(workstation, clones)]
    .filter((finding) => finding.isProblem)
    .map((finding) => finding.message)
}

/** Runs main, and captures what it printed. */
function run(workstation: FakeWorkstation): ScriptRun {
  return runRecorded((terminal) => main([], workstation, terminal, clone()))
}

describe('the certificate', () => {
  it('is fine when trusted', () => {
    const workstation = new FakeWorkstation()

    expect(problems(workstation)).toEqual([])
    expect(workstation.calls).toEqual([CHECK_TRUST])
  })

  it('on macOS, names mise prep-host when untrusted', () => {
    expect(problems(new FakeWorkstation(false))).toEqual([
      "The HTTPS development certificate isn't trusted. Trust it with: mise prep-host",
    ])
  })

  it('off macOS, is no problem when untrusted, though it says so', () => {
    const workstation = new FakeWorkstation(false, 'linux')

    const findings = [...check(workstation, clone())]

    expect(findings[0]).toEqual({
      message:
        "The HTTPS development certificate isn't trusted, so the browser warns about the Aspire dashboard",
      isProblem: false,
    })
    expect(problems(workstation)).toEqual([])
  })
})

describe('the clone’s slot', () => {
  it('names mise prep-host when the clone has none', () => {
    expect(problems(new FakeWorkstation(), clone(false))).toEqual([
      "This clone has no slot on the workstation, so it would use another clone's ports and databases. Give it one with: mise prep-host",
    ])
  })
})

describe('main', () => {
  it('reports a problem, and exits nonzero', () => {
    const result = run(new FakeWorkstation(false))

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('Problem: The HTTPS development')
  })
})
