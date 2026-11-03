import { describe, expect, it } from 'vitest'
import { type AwsCli, main, type SessionInputs } from './aws-session.ts'
import { CommandFailedError, type Terminal } from './workstation.ts'

const FILES: Readonly<Record<string, string>> = {
  '.env': 'DEPLOY_ENV=dev\n',
  'envs/dev/workstation-config.yaml': 'awsProfile: acme-dev\n',
  'envs/staging/workstation-config.yaml': 'awsProfile: acme-staging\n',
}

function without(
  ...paths: readonly string[]
): (path: string) => string | undefined {
  return (path) => (paths.includes(path) ? undefined : FILES[path])
}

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
  const inputs: SessionInputs = {
    deployEnv: undefined,
    knownEnvironments: ['dev', 'staging'],
    read: without(),
    ...overrides,
  }
  return {
    exitCode: main(args, aws, () => inputs, terminal),
    stderr: err.join('\n'),
  }
}

describe('sign-in', () => {
  it('signs in to the profile for the target environment', () => {
    const aws = new FakeAws()

    expect(run(['sign-in'], aws).exitCode).toBe(0)
    expect(aws.calls).toEqual(['check acme-dev', 'sign in acme-dev'])
  })

  it('follows the variable', () => {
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

  it('does nothing for a contributor with no workstation config', () => {
    const aws = new FakeAws()

    const result = run(['sign-in'], aws, {
      read: without('envs/dev/workstation-config.yaml'),
    })

    expect(result.exitCode).toBe(0)
    expect(aws.calls).toEqual([])
  })

  it('names what is wrong in a workstation config', () => {
    const aws = new FakeAws()

    const result = run(['sign-in'], aws, {
      read: (path) => (path === '.env' ? FILES['.env'] : 'nope: 1\n'),
    })

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('awsProfile is required')
    expect(aws.calls).toEqual([])
  })

  it('names a selected folder that no longer exists', () => {
    const aws = new FakeAws()

    const result = run(['sign-in'], aws, { knownEnvironments: ['staging'] })

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('envs/dev')
    expect(aws.calls).toEqual([])
  })

  it('fails without a selection', () => {
    const aws = new FakeAws()

    const result = run(['sign-in'], aws, { read: without('.env') })

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('just session-up')
    expect(aws.calls).toEqual([])
  })
})

describe('sign-out', () => {
  it('signs out', () => {
    const aws = new FakeAws(true)

    expect(run(['sign-out'], aws).exitCode).toBe(0)
    expect(aws.calls).toEqual(['sign out'])
  })

  it('does nothing for a contributor with no workstation config', () => {
    const aws = new FakeAws(true)

    expect(
      run(['sign-out'], aws, {
        read: without('envs/dev/workstation-config.yaml'),
      }).exitCode,
    ).toBe(0)
    expect(aws.calls).toEqual([])
  })

  it('does nothing without a selection', () => {
    const aws = new FakeAws(true)

    expect(run(['sign-out'], aws, { read: without('.env') }).exitCode).toBe(0)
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
