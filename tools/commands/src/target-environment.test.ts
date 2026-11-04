import { describe, expect, it } from 'vitest'
import {
  main,
  resolveTargetEnvironment,
  type TargetEnvironmentHost,
} from './target-environment.ts'
import type { Terminal } from './workstation.ts'

const KNOWN = ['dev', 'staging']

const local = {
  deployEnv: undefined,
  isContinuousIntegration: false,
  knownEnvironments: KNOWN,
}

function inFile(text: string | undefined): () => string | undefined {
  return () => text
}

describe('resolveTargetEnvironment', () => {
  it('reads the selection file', () => {
    expect(
      resolveTargetEnvironment({ ...local, read: inFile('DEPLOY_ENV=dev\n') }),
    ).toEqual({ status: 'selected', name: 'dev', isFromDeployEnv: false })
  })

  it('lets the variable override the file', () => {
    expect(
      resolveTargetEnvironment({
        ...local,
        deployEnv: 'staging',
        read: inFile('DEPLOY_ENV=dev\n'),
      }),
    ).toEqual({ status: 'selected', name: 'staging', isFromDeployEnv: true })
  })

  it('needs no file when the variable is set', () => {
    expect(
      resolveTargetEnvironment({
        ...local,
        deployEnv: 'dev',
        read: inFile(undefined),
      }).status,
    ).toBe('selected')
  })

  it('treats an empty variable as unset', () => {
    expect(
      resolveTargetEnvironment({
        ...local,
        deployEnv: '',
        read: inFile('DEPLOY_ENV=dev\n'),
      }),
    ).toMatchObject({ name: 'dev', isFromDeployEnv: false })
  })

  it.each([
    ['among other lines', 'A=1\nDEPLOY_ENV=dev\nB=2\n'],
    ['with export', 'export DEPLOY_ENV=dev\n'],
    ['in double quotes', 'DEPLOY_ENV="dev"\n'],
    ['in single quotes', "DEPLOY_ENV='dev'\n"],
  ])('finds the selection %s', (_case, text) => {
    expect(
      resolveTargetEnvironment({ ...local, read: inFile(text) }),
    ).toMatchObject({ name: 'dev' })
  })

  it.each([
    ['no file', undefined],
    ['an empty file', ''],
    ['other lines only', 'A=1\n'],
    ['an empty value', 'DEPLOY_ENV=\n'],
    ['a similar name', 'NOT_DEPLOY_ENV=dev\n'],
  ])('fails naming the fix, and never defaults, with %s', (_case, text) => {
    expect(resolveTargetEnvironment({ ...local, read: inFile(text) })).toEqual({
      status: 'unavailable',
      problem: expect.stringContaining('just session-up') as string,
    })
  })

  it('names a selected folder that does not exist', () => {
    expect(
      resolveTargetEnvironment({ ...local, read: inFile('DEPLOY_ENV=prod\n') }),
    ).toEqual({
      status: 'unavailable',
      problem: "There's no envs/prod folder. These exist: dev, staging.",
    })
  })

  it('names a folder that the variable names, and does not exist', () => {
    expect(
      resolveTargetEnvironment({
        ...local,
        deployEnv: 'prod',
        read: inFile('DEPLOY_ENV=dev\n'),
      }).status,
    ).toBe('unavailable')
  })

  it('refuses the example', () => {
    expect(
      resolveTargetEnvironment({
        ...local,
        deployEnv: 'example',
        read: inFile(undefined),
      }),
    ).toEqual({
      status: 'unavailable',
      problem: expect.stringContaining("can't be selected") as string,
    })
  })

  it.each(['Dev', 'dev;rm', '1dev', 'de v', '../dev'])(
    'refuses the name %s',
    (name) => {
      expect(
        resolveTargetEnvironment({
          ...local,
          deployEnv: name,
          read: inFile(undefined),
        }).status,
      ).toBe('unavailable')
    },
  )

  describe('in CI', () => {
    const ci = { ...local, isContinuousIntegration: true }

    it('uses the variable', () => {
      expect(
        resolveTargetEnvironment({
          ...ci,
          deployEnv: 'dev',
          read: inFile(undefined),
        }).status,
      ).toBe('selected')
    })

    it('says that the variable is required, ignoring any file', () => {
      expect(
        resolveTargetEnvironment({ ...ci, read: inFile('DEPLOY_ENV=dev\n') }),
      ).toEqual({
        status: 'unavailable',
        problem: expect.stringContaining('In CI') as string,
      })
    })

    it('still needs its folder', () => {
      expect(
        resolveTargetEnvironment({
          ...ci,
          deployEnv: 'prod',
          read: inFile(undefined),
        }).status,
      ).toBe('unavailable')
    })
  })
})

function hostWith(
  file: string | undefined,
  overrides: Partial<TargetEnvironmentHost> = {},
): TargetEnvironmentHost & { written: () => string | undefined } {
  let written: string | undefined
  return {
    ...local,
    read: () => file,
    shellAwsProfile: undefined,
    writeSelectionFile: (contents) => {
      written = contents
    },
    written: () => written,
    ...overrides,
  }
}

function run(
  args: readonly string[],
  host: TargetEnvironmentHost,
): { exitCode: number; stdout: string; stderr: string } {
  const out: string[] = []
  const err: string[] = []
  const terminal: Terminal = {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  }
  const exitCode = main(args, () => host, terminal)
  return { exitCode, stdout: out.join('\n'), stderr: err.join('\n') }
}

describe('show', () => {
  it('names the environment, and the file it comes from', () => {
    expect(run(['show'], hostWith('DEPLOY_ENV=dev\n'))).toEqual({
      exitCode: 0,
      stdout: 'dev (from .env)',
      stderr: '',
    })
  })

  it('says when the variable decides it', () => {
    expect(
      run(['show'], hostWith(undefined, { deployEnv: 'staging' })).stdout,
    ).toBe('staging (from the DEPLOY_ENV variable)')
  })

  it('fails naming the fix without a selection', () => {
    const result = run(['show'], hostWith(undefined))

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('just session-up')
  })
})

describe('select-default', () => {
  it('selects dev, and says so, when none is selected', () => {
    const host = hostWith(undefined)

    const result = run(['select-default'], host)

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('No target environment was selected')
    expect(result.stdout).toContain('selected dev')
    expect(host.written()).toBe('DEPLOY_ENV=dev\n')
  })

  it('keeps what else the file holds', () => {
    const host = hostWith('A=1')

    run(['select-default'], host)

    expect(host.written()).toBe('A=1\nDEPLOY_ENV=dev\n')
  })

  it.each([
    ['in the file', hostWith('DEPLOY_ENV=staging\n')],
    ['in the variable', hostWith(undefined, { deployEnv: 'staging' })],
  ])('changes and prints nothing when one is selected %s', (_case, host) => {
    expect(run(['select-default'], host)).toEqual({
      exitCode: 0,
      stdout: '',
      stderr: '',
    })
    expect(host.written()).toBeUndefined()
  })

  it('fails on a selection whose folder is gone, rather than replacing it', () => {
    const host = hostWith('DEPLOY_ENV=old\n')

    const result = run(['select-default'], host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('envs/old')
    expect(host.written()).toBeUndefined()
  })

  it('fails when dev has no folder', () => {
    const host = hostWith(undefined, { knownEnvironments: ['staging'] })

    const result = run(['select-default'], host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('envs/dev')
    expect(host.written()).toBeUndefined()
  })
})

describe('switch', () => {
  it('replaces only the selection', () => {
    const host = hostWith('A=1\nDEPLOY_ENV=dev\nB=2\n')

    expect(run(['switch', 'staging'], host).exitCode).toBe(0)

    expect(host.written()).toBe('A=1\nDEPLOY_ENV=staging\nB=2\n')
  })

  it('creates the file', () => {
    const host = hostWith(undefined)

    run(['switch', 'staging'], host)

    expect(host.written()).toBe('DEPLOY_ENV=staging\n')
  })

  it('fails when the folder does not exist, writing nothing', () => {
    const host = hostWith('DEPLOY_ENV=dev\n')

    expect(run(['switch', 'prod'], host)).toEqual({
      exitCode: 1,
      stdout: '',
      stderr: "There's no envs/prod folder. These exist: dev, staging.",
    })
    expect(host.written()).toBeUndefined()
  })

  it('refuses the example, writing nothing', () => {
    const host = hostWith(undefined)

    const result = run(['switch', 'example'], host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain("can't be selected")
    expect(host.written()).toBeUndefined()
  })

  it('warns when the variable still decides the environment', () => {
    const result = run(
      ['switch', 'dev'],
      hostWith(undefined, { deployEnv: 'staging' }),
    )

    expect(result.exitCode).toBe(0)
    expect(result.stderr).toContain('still act on staging')
  })

  describe('the shell’s AWS_PROFILE', () => {
    function withProfile(
      shellAwsProfile: string | undefined,
      overrides: Partial<TargetEnvironmentHost> = {},
    ): TargetEnvironmentHost {
      return hostWith(undefined, {
        shellAwsProfile,
        read: (path) =>
          path === 'envs/staging/workstation-config.yaml'
            ? 'awsProfile: acme-staging\n'
            : undefined,
        ...overrides,
      })
    }

    it('gets a command to copy when it is unset', () => {
      const result = run(['switch', 'staging'], withProfile(undefined))

      expect(result.stdout).toContain('export AWS_PROFILE=acme-staging')
      expect(result.stderr).toBe('')
    })

    it('gets a warning when it names the previous environment’s', () => {
      const result = run(['switch', 'staging'], withProfile('acme-dev'))

      expect(result.exitCode).toBe(0)
      expect(result.stderr).toContain('AWS_PROFILE is acme-dev')
      expect(result.stderr).toContain('export AWS_PROFILE=acme-staging')
    })

    it('gets nothing when it is already right', () => {
      const result = run(['switch', 'staging'], withProfile('acme-staging'))

      expect(result.stdout).not.toContain('AWS_PROFILE')
      expect(result.stderr).toBe('')
    })

    it('gets nothing without a config, since that contributor doesn’t deploy', () => {
      const result = run(['switch', 'dev'], withProfile('anything'))

      expect(result.exitCode).toBe(0)
      expect(result.stdout).not.toContain('AWS_PROFILE')
      expect(result.stderr).toBe('')
    })

    it('gets nothing when DEPLOY_ENV still decides the environment', () => {
      const result = run(
        ['switch', 'staging'],
        withProfile(undefined, { deployEnv: 'dev' }),
      )

      expect(result.stdout).not.toContain('AWS_PROFILE')
      expect(result.stderr).toContain('still act on dev')
    })
  })
})

describe('main', () => {
  it.each([
    [[]],
    [['switch']],
    [['show', 'dev']],
    [['switch', 'a', 'b']],
    [['select-default', 'dev']],
    [['nope']],
  ])('refuses %j', (args: string[]) => {
    expect(run(args, hostWith(undefined)).exitCode).toBe(2)
  })

  it('prints its usage with --help', () => {
    expect(run(['--help'], hostWith(undefined)).stdout).toContain('Usage:')
  })
})
