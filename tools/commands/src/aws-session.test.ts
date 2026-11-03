import { describe, expect, it } from 'vitest'
import { type AwsCli, main, type SessionInputs } from './aws-session.ts'
import type { LocalConfig } from './local-config.ts'
import { CommandFailedError, type Terminal } from './workstation.ts'

const WITH_OPS: LocalConfig = {
  status: 'valid',
  settings: { ops: { environment: 'dev' } },
}

const WORKSTATION_CONFIG = 'envs/dev/workstation-config.yaml'

class FakeAws implements AwsCli {
  readonly calls: string[] = []
  private readonly signedIn: boolean
  private readonly fails: boolean

  constructor(signedIn = false, fails = false) {
    this.signedIn = signedIn
    this.fails = fails
  }

  isSignedIn(profile: string): boolean {
    this.calls.push(`check ${profile}`)
    return this.signedIn
  }

  signIn(profile: string): void {
    this.calls.push(`sign in ${profile}`)
    if (this.fails) {
      throw new CommandFailedError(['aws', 'sso', 'login'])
    }
  }

  signOut(): void {
    this.calls.push('sign out')
  }
}

function inputs(overrides: Partial<SessionInputs> = {}): SessionInputs {
  return {
    localConfig: WITH_OPS,
    deployEnv: undefined,
    knownEnvironments: ['dev', 'staging'],
    read: (path) => {
      if (path === WORKSTATION_CONFIG) {
        return 'awsProfile: acme-dev\n'
      }
      return path === 'envs/staging/workstation-config.yaml'
        ? 'awsProfile: acme-staging\n'
        : undefined
    },
    ...overrides,
  }
}

function run(
  args: readonly string[],
  aws: AwsCli,
  overrides: Partial<SessionInputs> = {},
): { exitCode: number; stderr: string } {
  const err: string[] = []
  const terminal: Terminal = {
    out: () => undefined,
    err: (line) => err.push(line),
  }
  return {
    exitCode: main(args, aws, () => inputs(overrides), terminal),
    stderr: err.join('\n'),
  }
}

describe('sign-in', () => {
  it('signs in to the profile for the target environment', () => {
    const aws = new FakeAws()

    expect(run(['sign-in'], aws).exitCode).toBe(0)
    expect(aws.calls).toEqual(['check acme-dev', 'sign in acme-dev'])
  })

  it('follows DEPLOY_ENV', () => {
    const aws = new FakeAws()

    run(['sign-in'], aws, { deployEnv: 'staging' })

    expect(aws.calls).toEqual(['check acme-staging', 'sign in acme-staging'])
  })

  it('opens no browser when already signed in', () => {
    const aws = new FakeAws(true)

    expect(run(['sign-in'], aws).exitCode).toBe(0)
    expect(aws.calls).toEqual(['check acme-dev'])
  })

  it('fails naming the command when signing in fails', () => {
    const result = run(['sign-in'], new FakeAws(false, true))

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('aws sso login')
  })

  it('names the file to create when there is no workstation config', () => {
    const aws = new FakeAws()

    const result = run(['sign-in'], aws, { read: () => undefined })

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain(WORKSTATION_CONFIG)
    expect(aws.calls).toEqual([])
  })

  it('names a selected folder that no longer exists', () => {
    const aws = new FakeAws()

    const result = run(['sign-in'], aws, { knownEnvironments: ['staging'] })

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('envs/dev')
    expect(aws.calls).toEqual([])
  })
})

describe('sign-out', () => {
  it('signs out', () => {
    const aws = new FakeAws(true)

    expect(run(['sign-out'], aws).exitCode).toBe(0)
    expect(aws.calls).toEqual(['sign out'])
  })

  it('needs no workstation config', () => {
    const aws = new FakeAws(true)

    expect(run(['sign-out'], aws, { read: () => undefined }).exitCode).toBe(0)
    expect(aws.calls).toEqual(['sign out'])
  })
})

describe.each(['sign-in', 'sign-out'])('%s', (command) => {
  it('does nothing without an ops section', () => {
    const aws = new FakeAws()

    const result = run([command], aws, {
      localConfig: { status: 'valid', settings: {} },
    })

    expect(result.exitCode).toBe(0)
    expect(aws.calls).toEqual([])
  })

  it('does nothing without a local configuration', () => {
    const aws = new FakeAws()

    const result = run([command], aws, { localConfig: { status: 'missing' } })

    expect(result.exitCode).toBe(0)
    expect(aws.calls).toEqual([])
  })

  it('names what is invalid', () => {
    const aws = new FakeAws()

    const result = run([command], aws, {
      localConfig: {
        status: 'invalid',
        issues: ['ops.environment is required'],
      },
    })

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('ops.environment is required')
    expect(aws.calls).toEqual([])
  })
})

describe('main', () => {
  it.each([[[]], [['nope']], [['sign-in', 'extra']]])(
    'refuses %j',
    (args: string[]) => {
      expect(run(args, new FakeAws()).exitCode).toBe(2)
    },
  )
})
