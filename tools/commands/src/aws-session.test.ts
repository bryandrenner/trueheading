import { describe, expect, it } from 'vitest'
import { type AwsCli, main } from './aws-session.ts'
import type { LocalConfig } from './local-config.ts'
import { CommandFailedError, type Terminal } from './workstation.ts'

const WITH_OPS: LocalConfig = {
  status: 'valid',
  settings: { ops: { awsProfile: 'acme-dev', environment: 'dev' } },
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
  config: LocalConfig = WITH_OPS,
): { exitCode: number; stderr: string } {
  const err: string[] = []
  const terminal: Terminal = {
    out: () => undefined,
    err: (line) => err.push(line),
  }
  return {
    exitCode: main(args, aws, () => config, terminal),
    stderr: err.join('\n'),
  }
}

describe('sign-in', () => {
  it('signs in to the profile in the ops section', () => {
    const aws = new FakeAws()

    expect(run(['sign-in'], aws).exitCode).toBe(0)
    expect(aws.calls).toEqual(['check acme-dev', 'sign in acme-dev'])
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
})

describe('sign-out', () => {
  it('signs out', () => {
    const aws = new FakeAws(true)

    expect(run(['sign-out'], aws).exitCode).toBe(0)
    expect(aws.calls).toEqual(['sign out'])
  })
})

describe.each(['sign-in', 'sign-out'])('%s', (command) => {
  it('does nothing without an ops section', () => {
    const aws = new FakeAws()

    expect(
      run([command], aws, { status: 'valid', settings: {} }).exitCode,
    ).toBe(0)
    expect(aws.calls).toEqual([])
  })

  it('does nothing without a local configuration', () => {
    const aws = new FakeAws()

    expect(run([command], aws, { status: 'missing' }).exitCode).toBe(0)
    expect(aws.calls).toEqual([])
  })

  it('names what is invalid', () => {
    const aws = new FakeAws()

    const result = run([command], aws, {
      status: 'invalid',
      issues: ['ops.awsProfile is required'],
    })

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('ops.awsProfile is required')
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
