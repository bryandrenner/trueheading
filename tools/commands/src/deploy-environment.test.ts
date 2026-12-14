import { describe, expect, it } from 'vitest'
import {
  isDeployEnvironmentSelected,
  main,
  resolveDeployEnvironment,
  type DeployEnvironmentHost,
} from './deploy-environment.ts'
import { readRepositoryFile } from './environment-files.ts'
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

describe('resolveDeployEnvironment', () => {
  it('reads the selection file', () => {
    expect(
      resolveDeployEnvironment({ ...local, read: inFile('DEPLOY_ENV=dev\n') }),
    ).toEqual({ status: 'selected', name: 'dev', isFromDeployEnv: false })
  })

  it('lets the variable override the file', () => {
    expect(
      resolveDeployEnvironment({
        ...local,
        deployEnv: 'staging',
        read: inFile('DEPLOY_ENV=dev\n'),
      }),
    ).toEqual({ status: 'selected', name: 'staging', isFromDeployEnv: true })
  })

  it('needs no file when the variable is set', () => {
    expect(
      resolveDeployEnvironment({
        ...local,
        deployEnv: 'dev',
        read: inFile(undefined),
      }).status,
    ).toBe('selected')
  })

  it('treats an empty variable as unset', () => {
    expect(
      resolveDeployEnvironment({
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
      resolveDeployEnvironment({ ...local, read: inFile(text) }),
    ).toMatchObject({ name: 'dev' })
  })

  it.each([
    ['no file', undefined],
    ['an empty file', ''],
    ['other lines only', 'A=1\n'],
    ['an empty value', 'DEPLOY_ENV=\n'],
    ['a similar name', 'NOT_DEPLOY_ENV=dev\n'],
  ])('fails naming the fix, and never defaults, with %s', (_case, text) => {
    expect(resolveDeployEnvironment({ ...local, read: inFile(text) })).toEqual({
      status: 'unavailable',
      problem:
        'No deploy environment is selected in .env. Select one with: mise select-deploy-env <name>, such as dev.',
    })
  })

  it('names a selected folder that does not exist', () => {
    expect(
      resolveDeployEnvironment({ ...local, read: inFile('DEPLOY_ENV=prod\n') }),
    ).toEqual({
      status: 'unavailable',
      problem: "There's no envs/prod folder. These exist: dev, staging.",
    })
  })

  it('names a folder that the variable names, and does not exist', () => {
    expect(
      resolveDeployEnvironment({
        ...local,
        deployEnv: 'prod',
        read: inFile('DEPLOY_ENV=dev\n'),
      }).status,
    ).toBe('unavailable')
  })

  it('refuses the example', () => {
    expect(
      resolveDeployEnvironment({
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
        resolveDeployEnvironment({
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
        resolveDeployEnvironment({
          ...ci,
          deployEnv: 'dev',
          read: inFile(undefined),
        }).status,
      ).toBe('selected')
    })

    it('says that the variable is required, ignoring any file', () => {
      expect(
        resolveDeployEnvironment({ ...ci, read: inFile('DEPLOY_ENV=dev\n') }),
      ).toEqual({
        status: 'unavailable',
        problem: expect.stringContaining('In CI') as string,
      })
    })

    it('still needs its folder', () => {
      expect(
        resolveDeployEnvironment({
          ...ci,
          deployEnv: 'prod',
          read: inFile(undefined),
        }).status,
      ).toBe('unavailable')
    })
  })
})

describe('isDeployEnvironmentSelected', () => {
  it.each([
    ['the file selects one', { read: inFile('DEPLOY_ENV=dev\n') }, true],
    ['the variable does', { deployEnv: 'dev', read: inFile(undefined) }, true],
    ['one that doesn’t exist is', { read: inFile('DEPLOY_ENV=prod\n') }, true],
    ['there’s no file', { read: inFile(undefined) }, false],
    ['the file selects none', { read: inFile('DEPLOY_ENV=\n') }, false],
    [
      'only the file does, in CI',
      { isContinuousIntegration: true, read: inFile('DEPLOY_ENV=dev\n') },
      false,
    ],
  ])('when %s', (_case, inputs, expected) => {
    expect(isDeployEnvironmentSelected({ ...local, ...inputs })).toBe(expected)
  })
})

describe('example.env', () => {
  it('selects none, since only deploying needs one', () => {
    const example = readRepositoryFile('example.env')

    expect(example).toContain('DEPLOY_ENV=')
    expect(
      isDeployEnvironmentSelected({ ...local, read: inFile(example) }),
    ).toBe(false)
  })
})

function hostWith(
  file: string | undefined,
  overrides: Partial<DeployEnvironmentHost> = {},
): DeployEnvironmentHost & { written: () => string | undefined } {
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
  host: DeployEnvironmentHost,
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
    expect(result.stderr).toContain('mise select-deploy-env <name>')
  })
})

describe('select', () => {
  it('replaces only the selection', () => {
    const host = hostWith('A=1\nDEPLOY_ENV=dev\nB=2\n')

    expect(run(['select', 'staging'], host).exitCode).toBe(0)

    expect(host.written()).toBe('A=1\nDEPLOY_ENV=staging\nB=2\n')
  })

  it('fills in the empty selection that example.env has', () => {
    const host = hostWith('# Why.\nDEPLOY_ENV=\n')

    run(['select', 'dev'], host)

    expect(host.written()).toBe('# Why.\nDEPLOY_ENV=dev\n')
  })

  it('creates the file', () => {
    const host = hostWith(undefined)

    run(['select', 'staging'], host)

    expect(host.written()).toBe('DEPLOY_ENV=staging\n')
  })

  it('fails when the folder does not exist, writing nothing', () => {
    const host = hostWith('DEPLOY_ENV=dev\n')

    expect(run(['select', 'prod'], host)).toEqual({
      exitCode: 1,
      stdout: '',
      stderr: "There's no envs/prod folder. These exist: dev, staging.",
    })
    expect(host.written()).toBeUndefined()
  })

  it('refuses the example, writing nothing', () => {
    const host = hostWith(undefined)

    const result = run(['select', 'example'], host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain("can't be selected")
    expect(host.written()).toBeUndefined()
  })

  it('warns when the variable still decides the environment', () => {
    const result = run(
      ['select', 'dev'],
      hostWith(undefined, { deployEnv: 'staging' }),
    )

    expect(result.exitCode).toBe(0)
    expect(result.stderr).toContain('still act on staging')
  })

  describe('the shell’s AWS_PROFILE', () => {
    function withProfile(
      shellAwsProfile: string | undefined,
      overrides: Partial<DeployEnvironmentHost> = {},
    ): DeployEnvironmentHost {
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
      const result = run(['select', 'staging'], withProfile(undefined))

      expect(result.stdout).toContain('export AWS_PROFILE=acme-staging')
      expect(result.stderr).toBe('')
    })

    it('gets a warning when it names the previous environment’s', () => {
      const result = run(['select', 'staging'], withProfile('acme-dev'))

      expect(result.exitCode).toBe(0)
      expect(result.stderr).toContain('AWS_PROFILE is acme-dev')
      expect(result.stderr).toContain('export AWS_PROFILE=acme-staging')
    })

    it('gets nothing when it is already right', () => {
      const result = run(['select', 'staging'], withProfile('acme-staging'))

      expect(result.stdout).not.toContain('AWS_PROFILE')
      expect(result.stderr).toBe('')
    })

    it('gets nothing without a config, since that contributor doesn’t deploy', () => {
      const result = run(['select', 'dev'], withProfile('anything'))

      expect(result.exitCode).toBe(0)
      expect(result.stdout).not.toContain('AWS_PROFILE')
      expect(result.stderr).toBe('')
    })

    it('gets nothing when DEPLOY_ENV still decides the environment', () => {
      const result = run(
        ['select', 'staging'],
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
    [['select', 'a', 'b']],
    [['nope']],
  ])('refuses %j', (args: string[]) => {
    expect(run(args, hostWith(undefined)).exitCode).toBe(2)
  })

  it('prints its usage with --help', () => {
    expect(run(['--help'], hostWith(undefined)).stdout).toContain('Usage:')
  })
})
