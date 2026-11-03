import { describe, expect, it } from 'vitest'
import type { JsonObject } from './json-schema.ts'
import type { LocalConfig } from './local-config.ts'
import {
  main,
  resolveTargetEnvironment,
  type TargetEnvironmentFiles,
} from './target-environment.ts'
import type { Terminal } from './workstation.ts'

const OPS = { awsProfile: 'acme-dev', environment: 'dev' }

function valid(settings: JsonObject = { ops: OPS }): LocalConfig {
  return { status: 'valid', settings }
}

describe('resolveTargetEnvironment', () => {
  const local = { deployEnv: undefined, isContinuousIntegration: false }

  it('reads the ops section', () => {
    expect(
      resolveTargetEnvironment({ ...local, localConfig: valid() }),
    ).toEqual({
      status: 'selected',
      name: 'dev',
      awsProfile: 'acme-dev',
      overriddenByDeployEnv: false,
    })
  })

  it('lets DEPLOY_ENV override the field, keeping the profile', () => {
    expect(
      resolveTargetEnvironment({
        ...local,
        localConfig: valid(),
        deployEnv: 'staging',
      }),
    ).toEqual({
      status: 'selected',
      name: 'staging',
      awsProfile: 'acme-dev',
      overriddenByDeployEnv: true,
    })
  })

  it('treats an empty DEPLOY_ENV as unset', () => {
    expect(
      resolveTargetEnvironment({
        ...local,
        localConfig: valid(),
        deployEnv: '',
      }),
    ).toMatchObject({ name: 'dev', overriddenByDeployEnv: false })
  })

  it('names the section to add when there is none', () => {
    expect(
      resolveTargetEnvironment({ ...local, localConfig: valid({}) }),
    ).toEqual({
      status: 'unavailable',
      problem: expect.stringContaining('"ops":') as string,
    })
  })

  it('still needs the section when DEPLOY_ENV is set locally', () => {
    expect(
      resolveTargetEnvironment({
        ...local,
        localConfig: valid({}),
        deployEnv: 'dev',
      }).status,
    ).toBe('unavailable')
  })

  it('names the fix for a missing file', () => {
    expect(
      resolveTargetEnvironment({
        ...local,
        localConfig: { status: 'missing' },
      }),
    ).toEqual({
      status: 'unavailable',
      problem: expect.stringContaining('just repo-wire') as string,
    })
  })

  it('names what is invalid', () => {
    expect(
      resolveTargetEnvironment({
        ...local,
        localConfig: {
          status: 'invalid',
          issues: ['ops.environment is required'],
        },
      }),
    ).toEqual({
      status: 'unavailable',
      problem: expect.stringContaining('ops.environment is required') as string,
    })
  })

  it.each(['Dev', 'dev;rm', '1dev', 'de v', '../dev'])(
    'refuses the name %s, which SOPS would run in a shell',
    (name) => {
      expect(
        resolveTargetEnvironment({
          ...local,
          localConfig: valid({ ops: { ...OPS, environment: name } }),
        }).status,
      ).toBe('unavailable')
    },
  )

  describe('in CI', () => {
    const ci = {
      localConfig: { status: 'missing' },
      isContinuousIntegration: true,
    } as const

    it('needs only DEPLOY_ENV, and no profile', () => {
      expect(resolveTargetEnvironment({ ...ci, deployEnv: 'dev' })).toEqual({
        status: 'selected',
        name: 'dev',
        awsProfile: undefined,
        overriddenByDeployEnv: true,
      })
    })

    it('says that DEPLOY_ENV is required', () => {
      expect(resolveTargetEnvironment({ ...ci, deployEnv: undefined })).toEqual(
        {
          status: 'unavailable',
          problem: expect.stringContaining('DEPLOY_ENV') as string,
        },
      )
    })
  })
})

class FakeFiles implements TargetEnvironmentFiles {
  written: string | undefined
  private readonly config: LocalConfig
  private readonly overrides: JsonObject

  constructor(
    config: LocalConfig = valid(),
    overrides: JsonObject = { ops: OPS },
  ) {
    this.config = config
    this.overrides = overrides
  }

  readLocalConfig(): LocalConfig {
    return this.config
  }

  readOverrides(): JsonObject {
    return this.overrides
  }

  writeOverrides(contents: string): void {
    this.written = contents
  }

  knownEnvironments(): readonly string[] {
    return ['dev', 'staging']
  }
}

function run(
  args: readonly string[],
  files: TargetEnvironmentFiles = new FakeFiles(),
  variables: NodeJS.ProcessEnv = {},
): { exitCode: number; stdout: string; stderr: string } {
  const out: string[] = []
  const err: string[] = []
  const terminal: Terminal = {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  }
  const exitCode = main(args, files, variables, terminal)
  return { exitCode, stdout: out.join('\n'), stderr: err.join('\n') }
}

describe('show', () => {
  it('names the environment, and where it comes from', () => {
    expect(run(['show'])).toEqual({
      exitCode: 0,
      stdout: 'dev (from config/local.json)',
      stderr: '',
    })
  })

  it('says when DEPLOY_ENV decides it', () => {
    expect(
      run(['show'], new FakeFiles(), { DEPLOY_ENV: 'staging' }).stdout,
    ).toBe('staging (from DEPLOY_ENV)')
  })

  it('names the section to add, and exits nonzero, without one', () => {
    const result = run(['show'], new FakeFiles(valid({})))

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('"ops":')
  })
})

describe('switch', () => {
  it('changes only the environment field', () => {
    const files = new FakeFiles(valid(), {
      $schema: './local.schema.json',
      ops: { awsProfile: 'acme-dev', environment: 'dev', later: 1 },
      after: true,
    })

    expect(run(['switch', 'staging'], files).exitCode).toBe(0)

    expect(files.written).toBe(
      `${JSON.stringify(
        {
          $schema: './local.schema.json',
          ops: { awsProfile: 'acme-dev', environment: 'staging', later: 1 },
          after: true,
        },
        null,
        2,
      )}\n`,
    )
  })

  it('refuses an environment that does not exist, writing nothing', () => {
    const files = new FakeFiles()

    const result = run(['switch', 'prod'], files)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('These exist: dev, staging')
    expect(files.written).toBeUndefined()
  })

  it('names the section to add without one, writing nothing', () => {
    const files = new FakeFiles(valid({}), {})

    const result = run(['switch', 'dev'], files)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('"ops":')
    expect(files.written).toBeUndefined()
  })

  it('refuses an invalid file, writing nothing', () => {
    const files = new FakeFiles(
      { status: 'invalid', issues: ['a is wrong'] },
      {},
    )

    expect(run(['switch', 'dev'], files).exitCode).toBe(1)
    expect(files.written).toBeUndefined()
  })

  it('warns when DEPLOY_ENV still decides the environment', () => {
    const result = run(['switch', 'dev'], new FakeFiles(), {
      DEPLOY_ENV: 'staging',
    })

    expect(result.exitCode).toBe(0)
    expect(result.stderr).toContain('still act on staging')
  })
})

describe('main', () => {
  it.each([
    [[]],
    [['switch']],
    [['show', 'dev']],
    [['switch', 'a', 'b']],
    [['nope']],
  ])('refuses %j', (args: string[]) => {
    expect(run(args).exitCode).toBe(2)
  })

  it('prints its usage with --help', () => {
    expect(run(['--help']).stdout).toContain('Usage:')
  })
})
