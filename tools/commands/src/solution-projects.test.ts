/**
 * Tests that B2cStarter.slnx lists every .NET project. Nx finds each project by its
 * file, so one that's missing still builds and tests. But `mise prep` restores the
 * solution, and `mise audit-deps` and `mise show-outdated-deps` read it, so they'd
 * skip the project without a word.
 */

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

describe('B2cStarter.slnx', () => {
  const inSolution = solutionProjects()
  const inRepository = repositoryProjects()

  it('lists every .NET project', () => {
    const missing = inRepository.filter((path) => !inSolution.includes(path))

    expect(
      missing,
      'Add each with: dotnet sln B2cStarter.slnx add <project>',
    ).toEqual([])
  })

  it('lists no project that’s gone', () => {
    const gone = inSolution.filter((path) => !inRepository.includes(path))

    expect(
      gone,
      'Remove each with: dotnet sln B2cStarter.slnx remove <project>',
    ).toEqual([])
  })
})

function solutionProjects(): string[] {
  const solution = readFileSync(
    join(REPOSITORY_ROOT, 'B2cStarter.slnx'),
    'utf8',
  )
  return [...solution.matchAll(/<Project\s[^>]*?Path="([^"]+)"/g)].map(
    (match) => match[1] ?? '',
  )
}

/** Lists the projects that git tracks or would, skipping any deleted. */
function repositoryProjects(): string[] {
  return execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '*.csproj'],
    { cwd: REPOSITORY_ROOT, encoding: 'utf8' },
  )
    .split('\n')
    .filter((path) => path !== '' && existsSync(join(REPOSITORY_ROOT, path)))
}
