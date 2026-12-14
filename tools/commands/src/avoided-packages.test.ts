/**
 * Tests that no project depends on a package that the technical spec avoids. The spec's
 * Avoided tools table gives each tool's reason and alternative, and the failure quotes
 * them. This adds only the names that the tool's packages have on NuGet and npm.
 */

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

const SPEC = 'docs/engineering/technical-spec.md'

// Each of the spec's rows, by its Tool cell, with what its packages' names match. NuGet
// ignores case, so these do too. A row with none has no package to look for.
const PACKAGES = new Map<string, RegExp[]>([
  ['Umbraco', [/^umbraco\./]],
  ['Moq', [/^moq(\.|$)/]],
  ['FluentAssertions', [/^fluentassertions(\.|$)/]],
  ['MediatR, AutoMapper', [/^mediatr(\.|$)/, /^automapper(\.|$)/]],
  ['MassTransit', [/^masstransit(\.|$)/]],
  ['Duende IdentityServer, Duende BFF', [/^duende\./]],
  ['Swashbuckle', [/^swashbuckle\./]],
  ['StyleCop.Analyzers', [/^stylecop\.analyzers(\.|$)/]],
  ['Serilog', [/^serilog(\.|$)/]],
  ['`@axa-fr/react-oidc`', [/^@axa-fr\/react-oidc/]],
  ['Terraform', []],
  // Valkey speaks Redis's protocol, so Redis's clients are Valkey's too.
  ['Redis', []],
  // GlitchTip takes Sentry's SDKs.
  ['Sentry (self-hosted)', []],
  ['Docker Desktop', []],
  ['Nx Cloud, Chromatic', [/^nx-cloud$/, /^chromatic$/, /^@chromatic-com\//]],
])

interface AvoidedTool {
  readonly tool: string
  readonly reason: string
  readonly instead: string
}

const AVOIDED_TOOLS = avoidedTools(readRepositoryFile(SPEC))

describe('the avoided tools', () => {
  // So that a tool added to the spec is checked for here.
  it('are each listed here, as the spec names them', () => {
    expect([...PACKAGES.keys()].sort()).toEqual(
      AVOIDED_TOOLS.map(({ tool }) => tool).sort(),
    )
  })
})

describe('the packages', () => {
  it('include none that the spec avoids', () => {
    const problems = [
      ...nugetPackages(readRepositoryFile('Directory.Packages.props')).map(
        (name) => ({ name, path: 'Directory.Packages.props' }),
      ),
      ...repositoryFiles('package.json', '**/package.json').flatMap((path) =>
        npmPackages(readRepositoryFile(path)).map((name) => ({ name, path })),
      ),
    ].flatMap(({ name, path }) => {
      const problem = problemWith(name)
      return problem === undefined ? [] : [`${path}: ${problem}`]
    })

    expect(problems).toEqual([])
  })
})

describe('problemWith', () => {
  it('names the spec’s reason, and what to use instead', () => {
    expect(problemWith('Moq')).toBe(
      `Moq is avoided (SponsorLink incident (2023)). Use NSubstitute instead. See Avoided tools, in ${SPEC}.`,
    )
  })

  it.each([
    'FluentAssertions',
    'MediatR.Contracts',
    'AutoMapper',
    'MassTransit.RabbitMQ',
    'Duende.BFF',
    'Swashbuckle.AspNetCore',
    'Serilog.AspNetCore',
    'serilog',
    'Umbraco.Cms',
    '@axa-fr/react-oidc',
    '@chromatic-com/storybook',
  ])('finds %s', (name) => {
    expect(problemWith(name)).toBeDefined()
  })

  it.each(['NSubstitute', 'StackExchange.Redis', 'nx', '@sentry/react'])(
    'allows %s',
    (name) => {
      expect(problemWith(name)).toBeUndefined()
    },
  )
})

describe('nugetPackages', () => {
  it('finds each version, however it’s laid out, and global references', () => {
    const props = `
      <PackageVersion Include="One" Version="1.0.0" />
      <PackageVersion
        Include="Two"
        Version="1.0.0"
      />
      <GlobalPackageReference Include="Three" Version="1.0.0" />`

    expect(nugetPackages(props)).toEqual(['One', 'Two', 'Three'])
  })
})

function problemWith(name: string): string | undefined {
  const avoided = AVOIDED_TOOLS.find(({ tool }) =>
    PACKAGES.get(tool)?.some((pattern) => pattern.test(name.toLowerCase())),
  )
  if (avoided === undefined) {
    return undefined
  }
  const reason = avoided.reason === '' ? '' : ` (${avoided.reason})`
  return `${name} is avoided${reason}. Use ${avoided.instead} instead. See Avoided tools, in ${SPEC}.`
}

/** Reads the spec's Avoided tools table, whose columns are Tool, Reason, and Instead. */
function avoidedTools(spec: string): AvoidedTool[] {
  const section = /^## Avoided tools\n(.*?)(?=^## )/ms.exec(spec)?.[1] ?? ''
  const [, , ...rows] = section
    .split('\n')
    .filter((line) => line.startsWith('|'))
  return rows.map((row) => {
    const [tool = '', reason = '', instead = ''] = row
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim())
    return { tool, reason, instead }
  })
}

function nugetPackages(props: string): string[] {
  return [
    ...props.matchAll(
      /<(?:PackageVersion|GlobalPackageReference)\s+Include="([^"]+)"/g,
    ),
  ].map((match) => match[1] ?? '')
}

function npmPackages(packageJson: string): string[] {
  const manifest = JSON.parse(packageJson) as Record<
    string,
    Record<string, string> | undefined
  >
  return [
    'dependencies',
    'devDependencies',
    'optionalDependencies',
    'peerDependencies',
  ].flatMap((kind) => Object.keys(manifest[kind] ?? {}))
}

/** Lists the files that git tracks or would, skipping any deleted. */
function repositoryFiles(...patterns: string[]): string[] {
  return execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', ...patterns],
    { cwd: REPOSITORY_ROOT, encoding: 'utf8' },
  )
    .split('\n')
    .filter((path) => path !== '' && existsSync(join(REPOSITORY_ROOT, path)))
}

function readRepositoryFile(path: string): string {
  return readFileSync(join(REPOSITORY_ROOT, path), 'utf8')
}
