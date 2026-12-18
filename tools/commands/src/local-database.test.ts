import { describe, expect, it } from 'vitest'
import {
  aspireVersion,
  type CommandResult,
  type LocalDatabaseHost,
  main,
  SEEDER,
} from './local-database.ts'
import type { Terminal } from './workstation.ts'

// The volume of a clone in a later slot, rather than the first clone's.
const VOLUME = 'b2c-starter-2-postgres-data'

const OK: CommandResult = { status: 0, stdout: '', stderr: '' }
const FAILED: CommandResult = { status: 1, stdout: '', stderr: 'failed\n' }

function described(seeder: {
  state: string
  startTimestamp?: string
  exitCode?: number | null
}): CommandResult {
  return {
    ...OK,
    stdout: JSON.stringify({ resources: [{ name: SEEDER, ...seeder }] }),
  }
}

const EARLIER_RUN = described({
  state: 'Finished',
  startTimestamp: '2026-11-17T15:24:06+00:00',
  exitCode: 0,
})

interface Fake {
  host: LocalDatabaseHost
  aspireCalls: (readonly string[])[]
  podmanCalls: (readonly string[])[]
}

// Answers each `describe` in turn, repeating the last, and each other command by its
// first two arguments.
function fakeHost(
  descriptions: readonly CommandResult[],
  answers: Readonly<Record<string, CommandResult>> = {},
): Fake {
  const aspireCalls: (readonly string[])[] = []
  const podmanCalls: (readonly string[])[] = []
  let described = 0
  let clock = 0
  return {
    aspireCalls,
    podmanCalls,
    host: {
      aspire: (args) => {
        aspireCalls.push(args)
        if (args[0] === 'describe') {
          const answer =
            descriptions[Math.min(described, descriptions.length - 1)]
          described += 1
          return answer ?? FAILED
        }
        return answers[args.slice(0, 2).join(' ')] ?? OK
      },
      podman: (args) => {
        podmanCalls.push(args)
        return answers[args.slice(0, 2).join(' ')] ?? OK
      },
      // Each reading moves the clock on by ten seconds.
      now: () => (clock += 10_000),
    },
  }
}

function run(
  args: readonly string[],
  host: LocalDatabaseHost,
): { exitCode: number; stdout: string; stderr: string } {
  const out: string[] = []
  const err: string[] = []
  const terminal: Terminal = {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  }
  const exitCode = main(args, host, terminal, () => VOLUME)
  return { exitCode, stdout: out.join('\n'), stderr: err.join('\n') }
}

describe('seed', () => {
  it('starts the DB seeder, and waits for a new run to succeed', () => {
    const fake = fakeHost([
      EARLIER_RUN,
      described({
        state: 'Running',
        startTimestamp: '2026-11-17T15:30:00+00:00',
        exitCode: null,
      }),
      described({
        state: 'Finished',
        startTimestamp: '2026-11-17T15:30:00+00:00',
        exitCode: 0,
      }),
    ])

    const result = run(['seed'], fake.host)

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Seeded the local databases')
    expect(fake.aspireCalls).toContainEqual(['resource', SEEDER, 'start'])
  })

  it('waits past the earlier run, which may still show for a moment', () => {
    const fake = fakeHost([
      EARLIER_RUN,
      EARLIER_RUN,
      described({
        state: 'Finished',
        startTimestamp: '2026-11-17T15:30:00+00:00',
        exitCode: 0,
      }),
    ])

    expect(run(['seed'], fake.host).exitCode).toBe(0)
    expect(
      fake.aspireCalls.filter(([command]) => command === 'describe'),
    ).toHaveLength(3)
  })

  it('fails, naming where the output is, if the new run fails', () => {
    const fake = fakeHost([
      EARLIER_RUN,
      described({
        state: 'Exited',
        startTimestamp: '2026-11-17T15:30:00+00:00',
        exitCode: 1,
      }),
    ])

    const result = run(['seed'], fake.host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('exit code 1')
    expect(result.stderr).toContain('Aspire dashboard')
  })

  it('names the fix, starting nothing, without a running AppHost', () => {
    const fake = fakeHost([FAILED])

    const result = run(['seed'], fake.host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('mise start')
    expect(fake.aspireCalls).not.toContainEqual(['resource', SEEDER, 'start'])
  })

  it('fails if the DB seeder doesn’t start', () => {
    const fake = fakeHost([EARLIER_RUN], {
      [`resource ${SEEDER}`]: FAILED,
    })

    const result = run(['seed'], fake.host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('didn’t start')
  })

  it('gives up if no new run finishes in time', () => {
    const fake = fakeHost([EARLIER_RUN])

    const result = run(['seed'], fake.host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('didn’t finish')
  })
})

describe('drop', () => {
  it('deletes the clone’s volume, and says how to create the databases again', () => {
    const fake = fakeHost([])

    const result = run(['drop'], fake.host)

    expect(result.exitCode).toBe(0)
    expect(fake.podmanCalls).toContainEqual([
      'ps',
      '--all',
      '--quiet',
      '--filter',
      `volume=${VOLUME}`,
    ])
    expect(fake.podmanCalls).toContainEqual(['volume', 'rm', VOLUME])
    expect(result.stdout).toContain('run: mise start')
  })

  it('refuses, deleting nothing, while a container uses the volume', () => {
    const fake = fakeHost([], { 'ps --all': { ...OK, stdout: 'abc123\n' } })

    const result = run(['drop'], fake.host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('Stop its `mise start`')
    expect(fake.podmanCalls).not.toContainEqual(['volume', 'rm', VOLUME])
  })

  it('succeeds, deleting nothing, without the volume', () => {
    const fake = fakeHost([], { 'volume inspect': FAILED })

    const result = run(['drop'], fake.host)

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('already gone')
    expect(result.stdout).toContain('run: mise start')
    expect(fake.podmanCalls).not.toContainEqual(['volume', 'rm', VOLUME])
  })

  it('names the fix if Podman can’t list the containers', () => {
    const fake = fakeHost([], { 'ps --all': FAILED })

    const result = run(['drop'], fake.host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('mise prep-session')
  })
})

describe('main', () => {
  it('refuses an unknown command', () => {
    const result = run(['reset'], fakeHost([]).host)

    expect(result.exitCode).toBe(2)
    expect(result.stderr).toContain('Usage:')
  })

  it('prints its usage with --help', () => {
    const result = run(['--help'], fakeHost([]).host)

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Usage:')
  })
})

describe('aspireVersion', () => {
  it('is the AppHost SDK’s', () => {
    expect(aspireVersion('<Project Sdk="Aspire.AppHost.Sdk/13.6.5">')).toBe(
      '13.6.5',
    )
  })

  it('reads the AppHost’s project file', () => {
    expect(aspireVersion()).toMatch(/^\d+\.\d+\.\d+/)
  })
})
