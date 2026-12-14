import { execFileSync } from 'node:child_process'
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { main } from './check-migrations.ts'

const MERGED = 'libs/database/Migrations/20260101000000_AddUsers.cs'
const ADDED = 'libs/database/Migrations/20260202000000_AddTeams.cs'
const SNAPSHOT = 'libs/database/Migrations/ProductDbContextModelSnapshot.cs'

/** Tests against a real repository, since what Git reports is the whole check. */
describe('check-migrations', () => {
  let root: string

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'check-migrations-'))
    git('init', '--quiet', '--initial-branch=main', '.')
    mkdirSync(join(root, 'libs/database/Migrations'), { recursive: true })
    write(MERGED)
    write(SNAPSHOT)
    commit()
    git('update-ref', 'refs/remotes/origin/main', 'HEAD')
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  it('passes when no migration has changed', () => {
    expect(run().exitCode).toBe(0)
  })

  it('passes for a new migration, the snapshot, and edits before a push', () => {
    write(ADDED)
    append(SNAPSHOT)
    commit()
    append(ADDED)

    expect(run()).toEqual({ exitCode: 0, stdout: '', stderr: '' })
  })

  it('fails for a merged migration edited in the working tree, naming the fix', () => {
    append(MERGED)

    const { exitCode, stderr } = run()

    expect(exitCode).toBe(1)
    expect(stderr).toContain(`Problem: ${MERGED} has reached main`)
    expect(stderr).toContain('git restore --source=')
    expect(stderr).toContain('"Add a database migration"')
  })

  it('fails for one edited in a commit', () => {
    append(MERGED)
    commit()

    expect(run().exitCode).toBe(1)
  })

  it('fails for one deleted', () => {
    rmSync(join(root, MERGED))

    expect(run().stderr).toContain(MERGED)
  })

  it('fails for one renamed', () => {
    renameSync(join(root, MERGED), join(root, ADDED))
    commit()

    expect(run().stderr).toContain(MERGED)
  })

  // Others' migrations reach main after this checkout leaves it.
  it('passes when main has moved on', () => {
    write(ADDED)
    commit()
    git('update-ref', 'refs/remotes/origin/main', 'HEAD')
    git('reset', '--quiet', '--hard', 'HEAD~1')

    expect(run().exitCode).toBe(0)
  })

  it('skips the check without origin/main, saying so even with --quiet', () => {
    git('update-ref', '-d', 'refs/remotes/origin/main')
    append(MERGED)

    const { exitCode, stdout } = run()

    expect(exitCode).toBe(0)
    expect(stdout).toContain("Skipped: there's no origin/main")
  })

  it('fails when the histories share no commit, as in a shallow clone', () => {
    git('checkout', '--quiet', '--orphan', 'unrelated')
    write(ADDED)
    commit()

    const { exitCode, stderr } = run()

    expect(exitCode).toBe(1)
    expect(stderr).toContain('git fetch --unshallow')
  })

  function run(): { exitCode: number; stdout: string; stderr: string } {
    const out: string[] = []
    const err: string[] = []
    const exitCode = main(['--quiet'], root, {
      out: (line) => out.push(line),
      err: (line) => err.push(line),
    })
    return { exitCode, stdout: out.join('\n'), stderr: err.join('\n') }
  }

  function write(path: string): void {
    writeFileSync(join(root, path), `// ${path}\n`)
  }

  function append(path: string): void {
    appendFileSync(join(root, path), '// Changed\n')
  }

  function commit(): void {
    git('add', '--all')
    git('commit', '--quiet', '--allow-empty', '--message', 'Change')
  }

  // Ignores the contributor's own Git settings, such as signing.
  function git(...args: readonly string[]): void {
    execFileSync(
      'git',
      ['-c', 'user.name=Test', '-c', 'user.email=test@example.test', ...args],
      {
        cwd: root,
        env: {
          ...process.env,
          GIT_CONFIG_GLOBAL: '/dev/null',
          GIT_CONFIG_SYSTEM: '/dev/null',
        },
      },
    )
  }
})
