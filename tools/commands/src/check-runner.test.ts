import { describe, expect, it } from 'vitest'
import {
  type Check,
  fine,
  type Finding,
  problem,
  runCheck,
} from './check-runner.ts'
import { runRecorded, type ScriptRun } from './support/recording-terminal.ts'
import { CommandFailedError } from './workstation.ts'

/** A check with the given findings, which records whether it ran. */
class FakeCheck implements Check {
  readonly usage = 'Usage: check-something [--quiet]'
  readonly afterProblems?: string
  hasRun = false
  private readonly results: readonly Finding[]

  constructor(results: readonly Finding[], afterProblems?: string) {
    this.results = results
    if (afterProblems !== undefined) {
      this.afterProblems = afterProblems
    }
  }

  *findings(): Generator<Finding> {
    this.hasRun = true
    yield* this.results
  }
}

function run(check: Check, ...args: string[]): ScriptRun {
  return runRecorded((terminal) => runCheck(check, args, terminal))
}

const PASSING = [fine('One is ready'), fine('Two is ready')]
const FAILING = [fine('One is ready'), problem("Two isn't. Fix it with: two")]

describe('a check that finds no problem', () => {
  it('prints each finding, says so, and exits zero', () => {
    expect(run(new FakeCheck(PASSING))).toEqual({
      exitCode: 0,
      stdout: '==> One is ready\n==> Two is ready\n==> No problems found',
      stderr: '',
    })
  })

  it('prints nothing with --quiet', () => {
    expect(run(new FakeCheck(PASSING), '--quiet')).toEqual({
      exitCode: 0,
      stdout: '',
      stderr: '',
    })
  })

  it('leaves out what follows problems', () => {
    expect(run(new FakeCheck(PASSING, 'See the docs.')).stderr).toBe('')
  })
})

describe('a check that finds a problem', () => {
  it('prints it to stderr, and exits nonzero', () => {
    expect(run(new FakeCheck(FAILING))).toEqual({
      exitCode: 1,
      stdout: '==> One is ready',
      stderr: "Problem: Two isn't. Fix it with: two",
    })
  })

  it('still prints it with --quiet, and nothing else', () => {
    expect(run(new FakeCheck(FAILING), '--quiet')).toEqual({
      exitCode: 1,
      stdout: '',
      stderr: "Problem: Two isn't. Fix it with: two",
    })
  })

  it('reports every problem, then once, what follows them', () => {
    const check = new FakeCheck([problem('One.'), problem('Two.')], 'See docs.')

    expect(run(check).stderr).toBe('Problem: One.\nProblem: Two.\nSee docs.')
  })
})

describe('the arguments', () => {
  it('print the usage with --help, checking nothing', () => {
    const check = new FakeCheck(FAILING)

    expect(run(check, '--help')).toEqual({
      exitCode: 0,
      stdout: check.usage,
      stderr: '',
    })
    expect(check.hasRun).toBe(false)
  })

  it('are refused if unknown, with the usage, checking nothing', () => {
    const check = new FakeCheck(PASSING)

    const { exitCode, stderr } = run(check, '--fix')

    expect(exitCode).toBe(2)
    expect(stderr).toContain('--fix')
    expect(stderr).toContain(check.usage)
    expect(check.hasRun).toBe(false)
  })
})

describe('a check that can’t finish', () => {
  it('reports a command that failed, and exits nonzero', () => {
    const error = new CommandFailedError(['git', 'diff'])

    expect(run(checkThatThrows(error))).toEqual({
      exitCode: 1,
      stdout: '',
      stderr: error.message,
    })
  })

  it('lets any other error through, since it’s a bug', () => {
    const error = new TypeError('Not a function')

    expect(() => run(checkThatThrows(error))).toThrow(error)
  })
})

function checkThatThrows(error: Error): Check {
  return {
    usage: 'Usage: check-something',
    findings: () => {
      throw error
    },
  }
}
