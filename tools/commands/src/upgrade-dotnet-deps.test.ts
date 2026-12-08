import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  type DotnetPackages,
  main,
  parseOutdatedPackages,
} from './upgrade-dotnet-deps.ts'
import { CommandFailedError, type Terminal } from './workstation.ts'

const SCRIPT = fileURLToPath(new URL('upgrade-dotnet-deps.ts', import.meta.url))

const CENTRAL_VERSIONS = `<Project>
  <ItemGroup>
    <PackageVersion Include="Aspire.Hosting.Testing" Version="13.6.0" />
    <PackageVersion Include="Microsoft.AspNetCore.OpenApi" Version="10.0.14" />
    <PackageVersion Include="xunit.v3" Version="4.0.0" />
  </ItemGroup>
  <ItemGroup>
    <GlobalPackageReference Include="Microsoft.CodeAnalysis.BannedApiAnalyzers" Version="5.0.0" />
  </ItemGroup>
</Project>
`

interface Listed {
  id: string
  requestedVersion: string
  latestVersion: string
  autoReferenced?: string
}

const XUNIT: Listed = {
  id: 'xunit.v3',
  requestedVersion: '4.0.0',
  latestVersion: '4.0.2',
}

const ANALYZERS: Listed = {
  id: 'Microsoft.CodeAnalysis.BannedApiAnalyzers',
  requestedVersion: '5.0.0',
  latestVersion: '5.6.0',
}

function reportOf(...topLevelPackages: Listed[]): string {
  return JSON.stringify({
    version: 1,
    projects: [
      // A project with nothing outdated has no frameworks.
      { path: 'up-to-date.csproj' },
      { path: 'outdated.csproj', frameworks: [{ topLevelPackages }] },
    ],
  })
}

/** Records what would change, and answers as a repository in a given state. */
class FakeDotnetPackages implements DotnetPackages {
  writtenVersions: string | undefined
  lockfilesUpdated = false
  private readonly report: string
  private readonly restoreFails: boolean

  constructor(report: string, restoreFails = false) {
    this.report = report
    this.restoreFails = restoreFails
  }

  listOutdated(): string {
    return this.report
  }

  readCentralVersions(): string {
    return CENTRAL_VERSIONS
  }

  writeCentralVersions(contents: string): void {
    this.writtenVersions = contents
  }

  updateLockfiles(): void {
    if (this.restoreFails) {
      throw new CommandFailedError(['dotnet', 'restore'])
    }
    this.lockfilesUpdated = true
  }
}

/** Runs main, and captures what it printed. */
function run(
  packages: DotnetPackages,
  ...args: string[]
): { exitCode: number; stdout: string; stderr: string } {
  const out: string[] = []
  const err: string[] = []
  const terminal: Terminal = {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  }
  const exitCode = main(args, packages, terminal)
  return { exitCode, stdout: out.join('\n'), stderr: err.join('\n') }
}

describe('parseOutdatedPackages', () => {
  it('reads each package once, however many projects use it', () => {
    const report = JSON.stringify({
      projects: [
        { frameworks: [{ topLevelPackages: [XUNIT] }] },
        { frameworks: [{ topLevelPackages: [XUNIT] }] },
      ],
    })

    expect(parseOutdatedPackages(report)).toEqual([
      { id: 'xunit.v3', currentVersion: '4.0.0', latestVersion: '4.0.2' },
    ])
  })

  it('finds nothing in a project with nothing outdated', () => {
    expect(parseOutdatedPackages(reportOf())).toEqual([])
  })

  it('skips a package that an SDK adds itself', () => {
    const report = reportOf({
      id: 'Some.Sdk.Package',
      requestedVersion: '1.0.0',
      latestVersion: '1.1.0',
      autoReferenced: 'true',
    })

    expect(parseOutdatedPackages(report)).toEqual([])
  })
})

describe('main', () => {
  it('moves a package to its newest version, and updates the lockfiles', () => {
    const packages = new FakeDotnetPackages(reportOf(XUNIT))

    const result = run(packages)

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Upgraded xunit.v3 from 4.0.0 to 4.0.2')
    expect(packages.writtenVersions).toBe(
      CENTRAL_VERSIONS.replace(
        '"xunit.v3" Version="4.0.0"',
        '"xunit.v3" Version="4.0.2"',
      ),
    )
    expect(packages.lockfilesUpdated).toBe(true)
  })

  // `dotnet package update` crashes on this element.
  it('moves a package that every project gets through the global element', () => {
    const packages = new FakeDotnetPackages(reportOf(ANALYZERS))

    run(packages)

    expect(packages.writtenVersions).toContain(
      '<GlobalPackageReference Include="Microsoft.CodeAnalysis.BannedApiAnalyzers" Version="5.6.0"',
    )
  })

  it('moves several packages in one edit', () => {
    const packages = new FakeDotnetPackages(reportOf(XUNIT, ANALYZERS))

    run(packages)

    expect(packages.writtenVersions).toContain('"xunit.v3" Version="4.0.2"')
    expect(packages.writtenVersions).toContain('Version="5.6.0"')
  })

  it.each([
    ['Aspire.Hosting.Testing', '13.6.0', '13.6.4', 'the Aspire SDK'],
    [
      'Microsoft.EntityFrameworkCore.Design',
      '10.0.14',
      '10.0.15',
      'the dotnet-ef tool',
    ],
    [
      'Microsoft.AspNetCore.OpenApi',
      '10.0.14',
      '10.0.15',
      "the API's base image",
    ],
    [
      'Microsoft.Extensions.ApiDescription.Server',
      '10.0.14',
      '10.0.15',
      "the API's base image",
    ],
    [
      'Microsoft.Extensions.Diagnostics.HealthChecks.EntityFrameworkCore',
      '10.0.14',
      '10.0.15',
      "the API's base image",
    ],
  ])(
    'holds %s, and says why',
    (id, requestedVersion, latestVersion, movesWith) => {
      const packages = new FakeDotnetPackages(
        reportOf({ id, requestedVersion, latestVersion }),
      )

      const result = run(packages)

      expect(result.exitCode).toBe(0)
      expect(result.stdout).toContain(
        `Holding ${id} at ${requestedVersion}, though ${latestVersion} is available, since it moves with ${movesWith}.`,
      )
      expect(packages.writtenVersions).toBeUndefined()
      expect(packages.lockfilesUpdated).toBe(false)
    },
  )

  it('changes nothing when nothing is outdated', () => {
    const packages = new FakeDotnetPackages(reportOf())

    const result = run(packages)

    expect(result.exitCode).toBe(0)
    expect(packages.writtenVersions).toBeUndefined()
    expect(packages.lockfilesUpdated).toBe(false)
  })

  it('changes nothing if it cannot find a declaration to edit', () => {
    const packages = new FakeDotnetPackages(
      reportOf(XUNIT, {
        id: 'Undeclared.Package',
        requestedVersion: '1.0.0',
        latestVersion: '1.1.0',
      }),
    )

    const result = run(packages)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('Undeclared.Package')
    expect(packages.writtenVersions).toBeUndefined()
  })

  it('changes nothing if a package has no version to move to', () => {
    const packages = new FakeDotnetPackages(
      reportOf({ ...XUNIT, latestVersion: 'Not found at the sources' }),
    )

    const result = run(packages)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('xunit.v3')
    expect(result.stderr).toContain('Not found at the sources')
    expect(packages.writtenVersions).toBeUndefined()
  })

  it('changes nothing if the list reports an error', () => {
    const packages = new FakeDotnetPackages(
      JSON.stringify({
        problems: [
          { level: 'error', text: 'Unable to load the service index' },
        ],
        projects: [],
      }),
    )

    const result = run(packages)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('Unable to load the service index')
    expect(packages.writtenVersions).toBeUndefined()
  })

  it('says what to do when the lockfiles cannot follow', () => {
    const packages = new FakeDotnetPackages(reportOf(XUNIT), true)

    const result = run(packages)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('dotnet restore')
    expect(result.stderr).toContain('undo the new versions')
  })

  it('refuses an unknown argument', () => {
    const packages = new FakeDotnetPackages(reportOf(XUNIT))

    const result = run(packages, '--major')

    expect(result.exitCode).toBe(2)
    expect(result.stderr).toContain('Usage:')
    expect(packages.writtenVersions).toBeUndefined()
  })

  it('prints its usage with --help, changing nothing', () => {
    const packages = new FakeDotnetPackages(reportOf(XUNIT))

    const result = run(packages, '--help')

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Usage:')
    expect(packages.writtenVersions).toBeUndefined()
  })
})

describe('the script', () => {
  it('runs directly on Node, with its types stripped', () => {
    const usage = execFileSync(process.execPath, [SCRIPT, '--help'], {
      encoding: 'utf8',
    })

    expect(usage).toContain('Usage:')
  })
})
