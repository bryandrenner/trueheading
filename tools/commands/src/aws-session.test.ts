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
): { exitCode: number; stdout: string; stderr: string } {
  const out: string[] = []
  const err: string[] = []
  const terminal: Terminal = {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  }
  const inputs: SessionInputs = {
    deployEnv: undefined,
    knownEnvironments: ['dev', 'staging'],
    read: without(),
    shellAwsProfile: undefined,
    ...overrides,
  }
  return {
    exitCode: main(args, aws, () => inputs, terminal),
    stdout: out.join('\n'),
    stderr: err.join('\n'),
  }
}

describe('the shell’s AWS_PROFILE, after signing in', () => {
  it.each([
    ['signing in', false],
    ['already signed in', true],
  ])('gets a command to copy when it is unset, %s', (_, signedIn) => {
    const result = run(['sign-in'], new FakeAws(signedIn))

    expect(result.stdout).toContain('export AWS_PROFILE=acme-dev')
    expect(result.stderr).toBe('')
  })

  it('follows the deploy environment', () => {
    const result = run(['sign-in'], new FakeAws(true), {
      deployEnv: 'staging',
    })

    expect(result.stdout).toContain('export AWS_PROFILE=acme-staging')
  })

  it('gets a warning when it is another profile', () => {
    const result = run(['sign-in'], new FakeAws(true), {
      shellAwsProfile: 'acme-other',
    })

    expect(result.exitCode).toBe(0)
    expect(result.stderr).toContain('AWS_PROFILE is acme-other')
    expect(result.stderr).toContain('export AWS_PROFILE=acme-dev')
  })

  it('gets nothing when it is already right', () => {
    const result = run(['sign-in'], new FakeAws(true), {
      shellAwsProfile: 'acme-dev',
    })

    expect(result.stdout).toBe('')
    expect(result.stderr).toBe('')
  })

  it('gets nothing if signing in fails', () => {
    const result = run(['sign-in'], new FakeAws(false, true))

    expect(result.exitCode).toBe(1)
    expect(result.stdout).toBe('')
  })

  it('gets nothing when signing out', () => {
    const result = run(['sign-out'], new FakeAws())

    expect(result.stdout).toBe('')
  })
})

describe('sign-in', () => {
  it('signs in to the profile for the deploy environment', () => {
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

  it('does nothing without a selection, which only deploying needs', () => {
    const aws = new FakeAws()

    const result = run(['sign-in'], aws, { read: without('.env') })

    expect(result).toEqual({ exitCode: 0, stdout: '', stderr: '' })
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
