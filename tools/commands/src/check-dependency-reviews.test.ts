import { describe, expect, it } from 'vitest'
import {
  type DependencyExceptions,
  type RecordedException,
  type RepositoryFiles,
} from './check-dependency-exceptions.ts'
import { check, localDate, main } from './check-dependency-reviews.ts'
import { type Terminal } from './workstation.ts'

interface TestCase {
  inputRecorded: RecordedException[]
  inputToday: string
  expectedProblems: string[]
}

describe('the dependency reviews', () => {
  it('pass when none is due', () => {
    const testCase = happyPathTestCase()

    expect(problemsFor(testCase)).toEqual(testCase.expectedProblems)
  })

  it('fail for an override that’s due today', () => {
    const testCase = happyPathTestCase()
    testCase.inputToday = '2027-01-08'
    testCase.expectedProblems = [
      'The npm override of minimatch for nx, in dependency-overrides.toml, was due for review on 2027-01-08. Remove it once this holds: Nx depends on minimatch 11.0.10 or later. Otherwise, check again, and set reviewBy to a later date.',
    ]

    expect(problemsFor(testCase)).toEqual(testCase.expectedProblems)
  })

  it('fail for an ignored vulnerability that’s past its date', () => {
    const testCase = happyPathTestCase()
    testCase.inputToday = '2027-02-01'
    testCase.expectedProblems = [
      'The npm override of minimatch for nx, in dependency-overrides.toml, was due for review on 2027-01-08. Remove it once this holds: Nx depends on minimatch 11.0.10 or later. Otherwise, check again, and set reviewBy to a later date.',
      'The ignore of UBUNTU-CVE-2026-95690, in osv-scanner.toml, was due for review on 2027-01-15. Otherwise, check again, and set ignoreUntil to a later date.',
    ]

    expect(problemsFor(testCase)).toEqual(testCase.expectedProblems)
  })

  // However far ahead, since OSV-Scanner sets no limit, and a cap would only
  // make for a commit of date bumps each month.
  it('pass for a review set far ahead', () => {
    const testCase = happyPathTestCase()
    setReviewBy(testCase, 0, '2099-12-31')

    expect(problemsFor(testCase)).toEqual(testCase.expectedProblems)
  })

  // check-dependency-exceptions reports the missing date.
  it('pass for an exception without a date', () => {
    const testCase = happyPathTestCase()
    setReviewBy(testCase, 0, undefined)
    testCase.inputToday = '2027-01-10'

    expect(problemsFor(testCase)).toEqual(testCase.expectedProblems)
  })
})

describe('main', () => {
  it('says when the next review is due, and exits zero', () => {
    const testCase = happyPathTestCase()

    const { exitCode, stdout } = run(testCase)

    expect(exitCode).toBe(0)
    expect(stdout).toContain(
      'None of the 2 dependency exceptions is due for review, the next on 2027-01-08',
    )
  })

  it('names each due review, and where to read about them, and exits nonzero', () => {
    const testCase = happyPathTestCase()
    testCase.inputToday = '2027-01-08'

    const { exitCode, stderr } = run(testCase, ['--quiet'])

    expect(exitCode).toBe(1)
    expect(stderr).toContain('Problem: The npm override of minimatch for nx')
    expect(stderr).toContain(
      '"Review an override, a pin, or an ignored vulnerability"',
    )
  })

  it('reports a file it can’t read', () => {
    const testCase = happyPathTestCase()
    const files = repositoryFiles(
      '[[IgnoredVulns]]\nid = "GHSA-xxxx-xxxx-xxxx"\nignoreUntil = 2026-12-15T00:00:00Z',
    )

    const { exitCode, stderr } = run(testCase, ['--quiet'], files)

    expect(exitCode).toBe(1)
    expect(stderr).toContain(
      "Problem: osv-scanner.toml, line 3, isn't a key with a string or a date",
    )
  })
})

describe('localDate', () => {
  it('is the date where the contributor is', () => {
    expect(localDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })
})

function problemsFor(testCase: TestCase): string[] {
  const exceptions: DependencyExceptions = {
    npmOverrides: [],
    transitivePins: [],
    recorded: testCase.inputRecorded,
  }
  return [...check(exceptions, testCase.inputToday)]
    .filter((finding) => finding.isProblem)
    .map((finding) => finding.message)
}

function run(
  testCase: TestCase,
  args: string[] = [],
  files: RepositoryFiles = repositoryFiles(
    '[[IgnoredVulns]]\nid = "UBUNTU-CVE-2026-95690"\nreason = "Unreachable."\nignoreUntil = 2027-01-15',
  ),
): { exitCode: number; stdout: string; stderr: string } {
  const out: string[] = []
  const err: string[] = []
  const terminal: Terminal = {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  }
  const exitCode = main(args, files, testCase.inputToday, terminal)
  return { exitCode, stdout: out.join('\n'), stderr: err.join('\n') }
}

/**
 * A repository with the happy path's one npm override, in package.json and
 * dependency-overrides.toml, and the given osv-scanner.toml.
 */
function repositoryFiles(osvConfig: string): RepositoryFiles {
  const files = new Map<string, string>([
    [
      'package.json',
      JSON.stringify({ overrides: { nx: { minimatch: '^11.0.10' } } }),
    ],
    ['Directory.Packages.props', '<Project />'],
    [
      'dependency-overrides.toml',
      [
        '[[npm]]',
        'parent = "nx"',
        'package = "minimatch"',
        'reason = "Nx pins a vulnerable minimatch."',
        'removeOnce = "Nx depends on minimatch 11.0.10 or later."',
        'reviewBy = 2027-01-08',
      ].join('\n'),
    ],
    ['osv-scanner.toml', osvConfig],
  ])
  return {
    read: (path) => {
      const content = files.get(path)
      if (content === undefined) {
        throw new Error(`Unexpected read of ${path}`)
      }
      return content
    },
    projectFiles: () => [],
  }
}

function setReviewBy(
  testCase: TestCase,
  index: number,
  date: string | undefined,
): void {
  const entry = testCase.inputRecorded[index]
  if (entry === undefined) {
    throw new Error(`The happy path has no entry ${String(index)}`)
  }
  testCase.inputRecorded[index] = { ...entry, reviewBy: date }
}

function happyPathTestCase(): TestCase {
  return {
    inputRecorded: [
      {
        label: 'The npm override of minimatch for nx',
        key: 'npm:nx > minimatch',
        reason: 'Nx pins minimatch 11.0.8, which has GHSA-3924-r96c-gp9w.',
        removeOnce: 'Nx depends on minimatch 11.0.10 or later.',
        reviewBy: '2027-01-08',
        dateField: 'reviewBy',
        file: 'dependency-overrides.toml',
      },
      {
        label: 'The ignore of UBUNTU-CVE-2026-95690',
        reason: 'In DTLS, which .NET doesn’t use.',
        removeOnce: undefined,
        reviewBy: '2027-01-15',
        dateField: 'ignoreUntil',
        file: 'osv-scanner.toml',
      },
    ],
    inputToday: '2026-12-10',
    expectedProblems: [],
  }
}
