/**
 * Tests that what the migrations run on, and run with, stays in step, where one version is
 * pinned in more than one place: PostgreSQL locally with RDS's major version, `dotnet ef`
 * with EF Core's packages, and the .NET base images with each other.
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
  it('is the major version that RDS runs', () => {
    const major = captured(
      readRepositoryFile('infra/database/dev.tfvars'),
      /postgres_major_version\s*=\s*"(\d+)"/,
    )

    expect(
      captured(
        readRepositoryFile('apps/app-host/PinnedImages.cs'),
        /"docker\.io\/library\/postgres:(\d+)\./,
      ),
    ).toBe(major)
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

// Their digests differ, so only the runtime is compared.
describe('the .NET base images', () => {
  it('have the same runtime, with and without ICU', () => {
    const props = readRepositoryFile('Directory.Build.props')

    expect(
      captured(
        props,
        /<ChiseledAspNetImageWithIcu>mcr\.microsoft\.com\/dotnet\/aspnet:([\d.]+)-noble-chiseled-extra@sha256:[0-9a-f]{64}</,
      ),
    ).toBe(
      captured(
        props,
        /<ChiseledAspNetImage>mcr\.microsoft\.com\/dotnet\/aspnet:([\d.]+)-noble-chiseled@sha256:[0-9a-f]{64}</,
      ),
    )
  })
})
