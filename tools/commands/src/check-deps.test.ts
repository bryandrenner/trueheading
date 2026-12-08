import { describe, expect, it } from 'vitest'
import { main } from './check-deps.ts'
import type { Terminal } from './workstation.ts'

/** Runs main, with only the files given, and captures what it printed. */
function run(
  files: readonly string[],
  ...args: string[]
): { exitCode: number; stdout: string; stderr: string } {
  const out: string[] = []
  const err: string[] = []
  const terminal: Terminal = {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  }
  const exitCode = main(args, (path) => files.includes(path), terminal)
  return { exitCode, stdout: out.join('\n'), stderr: err.join('\n') }
}

describe("npm's packages", () => {
  it('are installed once npm has written its own lockfile', () => {
    const result = run(['node_modules/.package-lock.json'])

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain("npm's packages are installed")
  })

  // Such as when an install stops partway.
  it('aren’t installed without that lockfile, which names the fix', () => {
    const result = run(['node_modules/nx/package.json'])

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toBe(
      "Problem: npm's packages aren't installed. Install them with: mise prep-deps",
    )
  })
})

describe('main', () => {
  it('prints nothing with --quiet when they’re installed', () => {
    expect(run(['node_modules/.package-lock.json'], '--quiet')).toEqual({
      exitCode: 0,
      stdout: '',
      stderr: '',
    })
  })

  it('finds this checkout’s packages', () => {
    expect(main(['--quiet'])).toBe(0)
  })

  it('prints its usage with --help', () => {
    const result = run([], '--help')

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Usage:')
  })
})
