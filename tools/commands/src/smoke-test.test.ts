import { spawnSync, type SpawnSyncReturns } from 'node:child_process'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { main, type SmokeTestHost } from './smoke-test.ts'
import type { Terminal } from './workstation.ts'

const LIVE_CONFIG = `stateBucket: acme-staging-state
awsAccountId: '012345678901'
region: us-east-1
baseDomain: staging.example.com
`

interface Run {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
  /** Each run of the smoke tests, as its project root and URL. */
  readonly runs: readonly (readonly [string, string])[]
}

function hostWith(overrides: Partial<SmokeTestHost> = {}): SmokeTestHost {
  return {
    deployEnv: 'staging',
    deployedUrl: undefined,
    isContinuousIntegration: false,
    knownEnvironments: ['dev', 'staging'],
    read: (path) =>
      path === 'envs/staging/live-config.yaml' ? LIVE_CONFIG : undefined,
    runSmokeTests: () => 0,
    ...overrides,
  }
}

function run(
  host: SmokeTestHost = hostWith(),
  args: readonly string[] = ['apps/public-website'],
): Run {
  const out: string[] = []
  const err: string[] = []
  const runs: (readonly [string, string])[] = []
  const terminal: Terminal = {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  }
  const exitCode = main(
    args,
    () => ({
      ...host,
      runSmokeTests: (projectRoot, url) => {
        runs.push([projectRoot, url])
        return host.runSmokeTests(projectRoot, url)
      },
    }),
    terminal,
  )
  return { exitCode, stdout: out.join('\n'), stderr: err.join('\n'), runs }
}

describe('the URL that the smoke tests request', () => {
  it('is the deploy environment’s base domain', () => {
    const result = run()

    expect(result.exitCode).toBe(0)
    expect(result.runs).toEqual([
      ['apps/public-website', 'https://staging.example.com'],
    ])
    expect(result.stdout).toBe('==> Smoke-testing https://staging.example.com')
  })

  it('is DEPLOYED_URL, if it’s set, without a deploy environment', () => {
    const result = run(
      hostWith({
        deployEnv: undefined,
        deployedUrl: 'https://other.example.com',
        read: () => undefined,
      }),
    )

    expect(result.runs).toEqual([
      ['apps/public-website', 'https://other.example.com'],
    ])
  })

  it('is the base domain if DEPLOYED_URL is empty', () => {
    const result = run(hostWith({ deployedUrl: '' }))

    expect(result.runs).toEqual([
      ['apps/public-website', 'https://staging.example.com'],
    ])
  })
})

describe('what stops the smoke tests before they run', () => {
  it('names how to select a deploy environment, if none is', () => {
    const result = run(
      hostWith({ deployEnv: undefined, read: () => undefined }),
    )

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('No deploy environment is selected.')
    expect(result.runs).toEqual([])
  })

  it('names the deploy environment’s missing live config', () => {
    const result = run(hostWith({ read: () => undefined }))

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('envs/staging/live-config.yaml')
    expect(result.runs).toEqual([])
  })
})

describe('main', () => {
  it('fails as the smoke tests do', () => {
    expect(run(hostWith({ runSmokeTests: () => 3 })).exitCode).toBe(3)
  })

  it.each([
    [[]],
    [['apps/public-website', 'extra']],
    [['../elsewhere']],
    [['apps/public-website/../../elsewhere']],
    [['/apps/public-website']],
  ])('refuses %j, running nothing', (args: string[]) => {
    const result = run(hostWith(), args)

    expect(result.exitCode).toBe(2)
    expect(result.runs).toEqual([])
  })

  it('prints its usage with --help', () => {
    const result = run(hostWith(), ['--help'])

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Usage:')
    expect(result.runs).toEqual([])
  })
})

// A stand-in for Vitest comes first on the PATH, so that this requests nothing.
describe('the script', () => {
  const SCRIPT = fileURLToPath(new URL('./smoke-test.ts', import.meta.url))

  function runWithStandInVitest(
    env: NodeJS.ProcessEnv,
  ): SpawnSyncReturns<string> {
    const folder = mkdtempSync(join(tmpdir(), 'smoke-test-'))
    try {
      const vitest = join(folder, 'vitest')
      writeFileSync(
        vitest,
        '#!/bin/sh\necho "in $(basename "$PWD"): vitest $* at $DEPLOYED_URL"\nexit 3\n',
      )
      chmodSync(vitest, 0o755)
      return spawnSync(process.execPath, [SCRIPT, 'apps/public-website'], {
        encoding: 'utf8',
        env: {
          ...process.env,
          DEPLOYED_URL: '',
          PATH: `${folder}${delimiter}${process.env['PATH'] ?? ''}`,
          ...env,
        },
      })
    } finally {
      rmSync(folder, { recursive: true })
    }
  }

  it('runs the project’s smoke tests at the real deploy environment’s URL', () => {
    const result = runWithStandInVitest({ CI: 'true', DEPLOY_ENV: 'dev' })

    expect(result.stdout).toContain(
      'in public-website: vitest run --project smoke at https://b2cstarter.drenner.tech',
    )
    expect(result.status).toBe(3)
  })

  it('looks for the deploy environment in the real envs/ folder', () => {
    const result = runWithStandInVitest({ CI: 'true', DEPLOY_ENV: 'nosuchenv' })

    expect(result.status).toBe(1)
    expect(result.stderr).toContain("There's no envs/nosuchenv folder.")
  })
})
