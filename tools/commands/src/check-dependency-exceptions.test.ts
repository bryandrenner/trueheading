import { describe, expect, it } from 'vitest'
import {
  check,
  main,
  readExceptions,
  type RepositoryFiles,
} from './check-dependency-exceptions.ts'
import { runRecorded, type ScriptRun } from './support/recording-terminal.ts'

interface ManifestEntry {
  package?: string
  parent?: string
  reason?: string
  removeOnce?: string
  reviewBy?: string
}

interface IgnoredVuln {
  id: string
  reason?: string
  ignoreUntil?: string
}

interface TestCase {
  inputOverrides: Record<string, unknown>
  /** Each `PackageVersion` in Directory.Packages.props. */
  inputPackageVersions: string[]
  /** Each `PackageReference` in a project file. */
  inputPackageReferences: string[]
  inputNpmEntries: ManifestEntry[]
  inputNugetEntries: ManifestEntry[]
  inputIgnoredVulns: IgnoredVuln[]
  expectedProblems: string[]
}

describe('the dependency exceptions', () => {
  it('pass when each is recorded, with a reason and a review date', () => {
    const testCase = happyPathTestCase()

    expect(problemsFor(testCase)).toEqual(testCase.expectedProblems)
  })

  it('fail for an npm override that isn’t recorded', () => {
    const testCase = happyPathTestCase()
    testCase.inputOverrides['unified-engine'] = { glob: '^14.0.3' }
    testCase.expectedProblems = [
      "The npm override of glob for unified-engine, in package.json, isn't in dependency-overrides.toml. Add an [[npm]] entry for it.",
    ]

    expect(problemsFor(testCase)).toEqual(testCase.expectedProblems)
  })

  it('fail for a recorded npm override that’s gone', () => {
    const testCase = happyPathTestCase()
    delete testCase.inputOverrides['nx']
    testCase.expectedProblems = [
      'The npm override of minimatch for nx, in dependency-overrides.toml, is no longer in effect. Remove its entry.',
    ]

    expect(problemsFor(testCase)).toEqual(testCase.expectedProblems)
  })

  it('read an override at the top level, and one of a parent’s own version', () => {
    const testCase = happyPathTestCase()
    testCase.inputOverrides['semver'] = '^7.7.0'
    testCase.inputOverrides['svgo'] = { '.': '^4.1.0', 'css-what': '^8.1.0' }
    testCase.inputNpmEntries.push(
      { ...recordedFields(), package: 'semver' },
      { ...recordedFields(), package: 'svgo' },
    )
    testCase.expectedProblems = [
      "The npm override of css-what for svgo, in package.json, isn't in dependency-overrides.toml. Add an [[npm]] entry for it.",
    ]

    expect(problemsFor(testCase)).toEqual(testCase.expectedProblems)
  })

  it('fail for a transitive pin that isn’t recorded', () => {
    const testCase = happyPathTestCase()
    testCase.inputPackageVersions.push(
      'Microsoft.EntityFrameworkCore.Relational',
    )
    testCase.expectedProblems = [
      "Microsoft.EntityFrameworkCore.Relational is pinned in Directory.Packages.props, though no project references it, but isn't in dependency-overrides.toml. Add a [[nuget]] entry for it, or reference it from the projects that need it.",
    ]

    expect(problemsFor(testCase)).toEqual(testCase.expectedProblems)
  })

  it('fail for a recorded transitive pin that a project now references', () => {
    const testCase = happyPathTestCase()
    testCase.inputPackageReferences.push('microsoft.bcl.cryptography')
    testCase.expectedProblems = [
      'The NuGet pin of Microsoft.Bcl.Cryptography, in dependency-overrides.toml, is no longer in effect. Remove its entry.',
    ]

    expect(problemsFor(testCase)).toEqual(testCase.expectedProblems)
  })

  // A review date belongs to check-dependency-reviews, so that the date alone
  // never fails this check.
  it('pass whatever the review dates are', () => {
    const testCase = happyPathTestCase()
    setNpmReviewBy(testCase, '2000-01-01')
    setNpmReviewBy(testCase, '2099-12-31', 1)

    expect(problemsFor(testCase)).toEqual(testCase.expectedProblems)
  })

  it('fail for an entry without its reason, removeOnce, or date', () => {
    const testCase = happyPathTestCase()
    testCase.inputNugetEntries = [{ package: 'Microsoft.Bcl.Cryptography' }]
    testCase.expectedProblems = [
      'The NuGet pin of Microsoft.Bcl.Cryptography, in dependency-overrides.toml, has no reason.',
      'The NuGet pin of Microsoft.Bcl.Cryptography, in dependency-overrides.toml, has no removeOnce.',
      'The NuGet pin of Microsoft.Bcl.Cryptography, in dependency-overrides.toml, has no reviewBy date.',
    ]

    expect(problemsFor(testCase)).toEqual(testCase.expectedProblems)
  })

  it('fail for an ignored vulnerability without a reason or date', () => {
    const testCase = happyPathTestCase()
    testCase.inputIgnoredVulns = [{ id: 'GHSA-xxxx-xxxx-xxxx' }]
    testCase.expectedProblems = [
      'The ignore of GHSA-xxxx-xxxx-xxxx, in osv-scanner.toml, has no reason.',
      'The ignore of GHSA-xxxx-xxxx-xxxx, in osv-scanner.toml, has no ignoreUntil date.',
    ]

    expect(problemsFor(testCase)).toEqual(testCase.expectedProblems)
  })
})

describe('reading the TOML files', () => {
  it('skips other tables, and strips comments', () => {
    const osvConfig = [
      '[[PackageOverrides]]',
      'name = "lodash"',
      'ignore = true',
      '',
      '[[IgnoredVulns]] # The only one',
      "id = 'GHSA-xxxx-xxxx-xxxx' # A literal string",
      'reason = "Can\\u2019t reach it, # unused"',
      'ignoreUntil = 2026-12-15',
    ].join('\n')
    const files = withFile(
      filesFor(happyPathTestCase()),
      'osv-scanner.toml',
      osvConfig,
    )

    const { recorded } = readExceptions(files)

    expect(recorded.at(-1)).toMatchObject({
      label: 'The ignore of GHSA-xxxx-xxxx-xxxx',
      reason: 'Can’t reach it, # unused',
      reviewBy: '2026-12-15',
    })
  })

  it('reports a value it can’t read in a table it reads', () => {
    const testCase = happyPathTestCase()
    const files = withFile(
      filesFor(testCase),
      'osv-scanner.toml',
      '[[IgnoredVulns]]\nid = "GHSA-xxxx-xxxx-xxxx"\nignoreUntil = 2026-12-15T00:00:00Z',
    )

    const { exitCode, stderr } = run(testCase, { args: ['--quiet'], files })

    expect(exitCode).toBe(1)
    expect(stderr).toContain(
      "Problem: osv-scanner.toml: ignoreUntil, in a [[IgnoredVulns]] table, isn't a string or a date",
    )
  })

  it('reports a file that isn’t TOML, naming the line', () => {
    const testCase = happyPathTestCase()
    const files = withFile(
      filesFor(testCase),
      'dependency-overrides.toml',
      '[[npm]]\npackage = minimatch',
    )

    const { exitCode, stderr } = run(testCase, { args: ['--quiet'], files })

    expect(exitCode).toBe(1)
    expect(stderr).toContain('Problem: dependency-overrides.toml: Invalid TOML')
    expect(stderr).toContain('2:')
  })

  it('reports entries that aren’t in a list of tables', () => {
    const testCase = happyPathTestCase()
    const files = withFile(
      filesFor(testCase),
      'dependency-overrides.toml',
      '[npm]\npackage = "minimatch"',
    )

    const { exitCode, stderr } = run(testCase, { args: ['--quiet'], files })

    expect(exitCode).toBe(1)
    expect(stderr).toContain(
      "Problem: dependency-overrides.toml: npm isn't a list of [[npm]] tables.",
    )
  })
})

describe('main', () => {
  it('says how many exceptions are recorded, and exits zero', () => {
    const testCase = happyPathTestCase()

    const { exitCode, stdout } = run(testCase)

    expect(exitCode).toBe(0)
    expect(stdout).toContain('Each of the 4 dependency exceptions is recorded')
  })

  it('names each problem, and where to read about them, and exits nonzero', () => {
    const testCase = happyPathTestCase()
    testCase.inputIgnoredVulns = [{ id: 'GHSA-xxxx-xxxx-xxxx' }]

    const { exitCode, stderr } = run(testCase, { args: ['--quiet'] })

    expect(exitCode).toBe(1)
    expect(stderr).toContain('Problem: The ignore of GHSA-xxxx-xxxx-xxxx')
    expect(stderr).toContain('"Override or pin a dependency"')
  })
})

function problemsFor(testCase: TestCase): string[] {
  return [...check(readExceptions(filesFor(testCase)))]
    .filter((finding) => finding.isProblem)
    .map((finding) => finding.message)
}

function run(
  testCase: TestCase,
  {
    args = [],
    files = filesFor(testCase),
  }: { args?: string[]; files?: RepositoryFiles } = {},
): ScriptRun {
  return runRecorded((terminal) => main(args, files, terminal))
}

function setNpmReviewBy(testCase: TestCase, date: string, index = 0): void {
  const entry = testCase.inputNpmEntries[index]
  if (entry === undefined) {
    throw new Error(`The happy path has no npm entry ${String(index)}`)
  }
  entry.reviewBy = date
}

function recordedFields(): ManifestEntry {
  return {
    reason: 'A reason.',
    removeOnce: 'Upstream catches up.',
    reviewBy: '2026-12-31',
  }
}

function withFile(
  files: RepositoryFiles,
  path: string,
  content: string,
): RepositoryFiles {
  return {
    read: (read) => (read === path ? content : files.read(read)),
    projectFiles: () => files.projectFiles(),
  }
}

/** Renders the test case's inputs as the repository's files. */
function filesFor(testCase: TestCase): RepositoryFiles {
  const files = new Map<string, string>([
    ['package.json', JSON.stringify({ overrides: testCase.inputOverrides })],
    [
      'Directory.Packages.props',
      `<Project>\n  <ItemGroup>\n${testCase.inputPackageVersions
        .map(
          (name) =>
            // Spans lines, as Prettier wraps a long one.
            `    <PackageVersion\n      Include="${name}"\n      Version="1.0.0"\n    />`,
        )
        .join('\n')}\n  </ItemGroup>\n</Project>`,
    ],
    [
      'apps/app/App.csproj',
      `<Project>\n  <ItemGroup>\n${testCase.inputPackageReferences
        .map((name) => `    <PackageReference Include="${name}" />`)
        .join('\n')}\n  </ItemGroup>\n</Project>`,
    ],
    [
      'dependency-overrides.toml',
      [
        ...testCase.inputNpmEntries.map((entry) => toml('npm', entry)),
        ...testCase.inputNugetEntries.map((entry) => toml('nuget', entry)),
      ].join('\n'),
    ],
    [
      'osv-scanner.toml',
      testCase.inputIgnoredVulns
        .map((entry) => toml('IgnoredVulns', entry))
        .join('\n'),
    ],
  ])
  return {
    read: (path) => {
      const content = files.get(path)
      if (content === undefined) {
        throw new Error(`Unexpected read of ${path}`)
      }
      return content
    },
    projectFiles: () => ['apps/app/App.csproj'],
  }
}

/** A TOML table in an array, with a bare date for each field ending in a date. */
function toml(table: string, entry: object): string {
  const lines = Object.entries(entry).map(([key, value]) =>
    key === 'reviewBy' || key === 'ignoreUntil'
      ? `${key} = ${String(value)}`
      : `${key} = ${JSON.stringify(value)}`,
  )
  return [`[[${table}]]`, ...lines].join('\n')
}

function happyPathTestCase(): TestCase {
  return {
    inputOverrides: {
      nx: { minimatch: '^11.0.10' },
      'eslint-plugin-jsx-a11y': { eslint: '$eslint' },
    },
    inputPackageVersions: ['MailKit', 'Microsoft.Bcl.Cryptography'],
    inputPackageReferences: ['MailKit'],
    inputNpmEntries: [
      {
        parent: 'nx',
        package: 'minimatch',
        reason: 'Nx pins minimatch 11.0.8, which has GHSA-3924-r96c-gp9w.',
        removeOnce: 'Nx depends on minimatch 11.0.10 or later.',
        reviewBy: '2027-01-08',
      },
      {
        parent: 'eslint-plugin-jsx-a11y',
        package: 'eslint',
        reason: 'Its peer dependency stops at ESLint 9.',
        removeOnce: 'It declares support for the ESLint in use.',
        reviewBy: '2027-01-08',
      },
    ],
    inputNugetEntries: [
      {
        package: 'Microsoft.Bcl.Cryptography',
        parent: 'Microsoft.IdentityModel.Tokens',
        reason: 'It asks for 10.0.2, which has GHSA-jhxf-6qff-p2jg.',
        removeOnce: 'It asks for 10.0.16 or later.',
        reviewBy: '2027-01-08',
      },
    ],
    inputIgnoredVulns: [
      {
        id: 'UBUNTU-CVE-2026-95690',
        reason: 'In DTLS, which .NET doesn’t use.',
        ignoreUntil: '2026-12-15',
      },
    ],
    expectedProblems: [],
  }
}
