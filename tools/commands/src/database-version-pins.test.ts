/**
 * Tests that what the migrations run on, and run with, stays in step, since each is
 * pinned in a file of its own: PostgreSQL locally and in the tests that run it, with
 * RDS's major version, and `dotnet ef` with EF Core's packages, and the
 * other .NET hosts' base images with the API's.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

function readRepositoryFile(path: string): string {
  return readFileSync(join(REPOSITORY_ROOT, path), 'utf8')
}

function captured(text: string, pattern: RegExp): string {
  const value = pattern.exec(text)?.[1]
  if (value === undefined) {
    throw new Error(`Nothing matches ${String(pattern)}.`)
  }
  return value
}

describe('PostgreSQL', () => {
  const appHost = readRepositoryFile('apps/app-host/AppHost.cs')
  const tag = captured(appHost, /WithImageTag\("([^"]+)"\)/)
  const digest = captured(appHost, /WithImageSHA256\("([^"]+)"\)/)

  it.each([
    'apps/api-database-tests/ApiDatabaseFixture.cs',
    'apps/api-image-tests/ApiContainerFixture.cs',
    'apps/db-migrator-image-tests/MigratorEnvironmentFixture.cs',
    'apps/identity-database-tests/IdentityDatabaseFixture.cs',
  ])('is the same image locally and in %s', (tests) => {
    expect(readRepositoryFile(tests)).toContain(
      `postgres:${tag}@sha256:${digest}`,
    )
  })

  it('is the major version that RDS runs', () => {
    const major = captured(
      readRepositoryFile('infra/database/dev.tfvars'),
      /postgres_major_version\s*=\s*"(\d+)"/,
    )

    expect(tag.split('.')[0]).toBe(major)
  })
})

describe('dotnet ef', () => {
  it('is the version of EF Core’s packages', () => {
    const { tools } = JSON.parse(readRepositoryFile('dotnet-tools.json')) as {
      tools: Record<string, { version: string }>
    }

    expect(tools['dotnet-ef']?.version).toBe(
      captured(
        readRepositoryFile('Directory.Packages.props'),
        /Include="Microsoft\.EntityFrameworkCore\.Design" Version="([^"]+)"/,
      ),
    )
  })
})

describe('each .NET host’s base image', () => {
  it.each([
    'apps/db-migrator/B2cStarter.DbMigrator.csproj',
    'apps/web-client/B2cStarter.WebClient.csproj',
  ])('in %s is the API’s', (project) => {
    const baseImage = /<ContainerBaseImage>([^<]+)</

    expect(captured(readRepositoryFile(project), baseImage)).toBe(
      captured(readRepositoryFile('apps/api/B2cStarter.Api.csproj'), baseImage),
    )
  })

  // The `-extra` variant, which has ICU, since comparing emails needs Unicode
  // normalization. Its digest differs from the API's image's.
  it('in the identity host’s project is the API’s runtime, with ICU', () => {
    expect(
      captured(
        readRepositoryFile('apps/identity/B2cStarter.Identity.csproj'),
        /<ContainerBaseImage>mcr\.microsoft\.com\/dotnet\/aspnet:([\d.]+)-noble-chiseled-extra@sha256:[0-9a-f]{64}</,
      ),
    ).toBe(
      captured(
        readRepositoryFile('apps/api/B2cStarter.Api.csproj'),
        /<ContainerBaseImage>mcr\.microsoft\.com\/dotnet\/aspnet:([\d.]+)-noble-chiseled@/,
      ),
    )
  })
})
