import { describe, expect, it } from 'vitest'
import {
  CONFIRMATION,
  main,
  MISE_TOOLS_FOR_VS_CODE,
  type NukeHost,
  withoutContentsOfListedFolders,
} from './nuke.ts'
import type { Terminal } from './workstation.ts'

// What Git ignores once a checkout is nuked: your configs, secrets, and notes.
const LEFT_IGNORED = [
  '.env',
  '.local/',
  'envs/dev/workstation-config.yaml',
  'envs/dev/workstation-secrets.enc.yaml',
]

interface FakeHost extends NukeHost {
  readonly tasks: string[]
  readonly removed: string[]
}

// A workstation with Nx installed, where you confirm, and every task passes.
function hostWith(overrides: Partial<NukeHost> = {}): FakeHost {
  const tasks: string[] = []
  const removed: string[] = []
  return {
    isContinuousIntegration: false,
    ask: () => CONFIRMATION,
    exists: (path) => path === 'node_modules/.bin/nx',
    runTask: (task) => {
      tasks.push(task)
      return 0
    },
    remove: (path) => {
      removed.push(path)
    },
    ignored: () => LEFT_IGNORED,
    tasks,
    removed,
    ...overrides,
  }
}

/** Runs main, and captures what it printed. */
function run(
  host: NukeHost,
  ...args: string[]
): { exitCode: number; stdout: string; stderr: string } {
  const out: string[] = []
  const err: string[] = []
  const terminal: Terminal = {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  }
  const exitCode = main(args, () => host, terminal)
  return { exitCode, stdout: out.join('\n'), stderr: err.join('\n') }
}

describe('nuking', () => {
  it('cleans, deletes the dependencies and mise’s tools for VS Code, then lists what’s left', () => {
    const host = hostWith()

    const result = run(host)

    expect(result.exitCode).toBe(0)
    expect(host.tasks).toEqual(['clean', 'delete-deps'])
    expect(host.removed).toEqual([MISE_TOOLS_FOR_VS_CODE])
    for (const path of LEFT_IGNORED) {
      expect(result.stdout).toContain(`  ${path}`)
    }
  })

  it('says when Git ignores nothing else', () => {
    const result = run(hostWith({ ignored: () => [] }))

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Git ignores nothing else')
  })

  it('skips cleaning without Nx, saying how to clean too', () => {
    const host = hostWith({ exists: () => false })

    const result = run(host)

    expect(result.exitCode).toBe(0)
    expect(host.tasks).toEqual(['delete-deps'])
    expect(result.stderr).toContain('mise prep-deps')
    expect(result.stdout).toContain('Deleted the dependencies')
  })

  it('stops, keeping the dependencies, if cleaning fails', () => {
    const host = hostWith({
      runTask: (task) => {
        host.tasks.push(task)
        return task === 'clean' ? 3 : 0
      },
    })

    const result = run(host)

    expect(result.exitCode).toBe(3)
    expect(host.tasks).toEqual(['clean'])
    expect(host.removed).toEqual([])
  })

  it('fails if deleting the dependencies fails', () => {
    const host = hostWith({
      runTask: (task) => {
        host.tasks.push(task)
        return task === 'delete-deps' ? 1 : 0
      },
    })

    expect(run(host).exitCode).toBe(1)
  })
})

describe('confirming', () => {
  it.each([['y'], ['yes'], ['']])(
    'cancels, deleting nothing, on %j',
    (answer) => {
      const host = hostWith({ ask: () => answer })

      const result = run(host)

      expect(result.exitCode).toBe(1)
      expect(result.stderr).toContain('nothing was deleted')
      expect(host.tasks).toEqual([])
      expect(host.removed).toEqual([])
    },
  )

  it('cancels at the end of the input', () => {
    const host = hostWith({ ask: () => undefined })

    expect(run(host).exitCode).toBe(1)
    expect(host.tasks).toEqual([])
  })

  it('doesn’t ask in CI', () => {
    const host = hostWith({
      isContinuousIntegration: true,
      ask: () => {
        throw new Error('asked in CI')
      },
    })

    expect(run(host).exitCode).toBe(0)
    expect(host.tasks).toEqual(['clean', 'delete-deps'])
  })
})

describe('withoutContentsOfListedFolders', () => {
  // Husky's folder has a .gitignore of its own that ignores everything in it.
  it('leaves out what’s in a listed folder', () => {
    expect(
      withoutContentsOfListedFolders([
        '.env',
        '.husky/_/',
        '.husky/_/.gitignore',
        '.husky/_/pre-commit',
        '.husky/pre-commit-notes',
      ]),
    ).toEqual(['.env', '.husky/_/', '.husky/pre-commit-notes'])
  })
})

describe('main', () => {
  it('refuses an argument', () => {
    expect(run(hostWith(), 'now').exitCode).toBe(2)
  })

  it('prints its usage with --help', () => {
    const result = run(hostWith(), '--help')

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Usage:')
  })
})
