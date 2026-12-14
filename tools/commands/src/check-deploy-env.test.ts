import { describe, expect, it } from 'vitest'
import {
  check,
  main,
  type DeployEnvironmentAccessInputs,
} from './check-deploy-env.ts'
import {
  CommandFailedError,
  type Executable,
  type Workstation,
} from './workstation.ts'
import { runRecorded, type ScriptRun } from './support/recording-terminal.ts'

const ROLE_ARN =
  'arn:aws:sts::227855172567:assumed-role/b2c-starter-dev-deploy/GitHubActions\n'

interface State {
  isContinuousIntegration?: boolean
  commands?: readonly string[]
  signedIn?: boolean
  arn?: string
  cannotReachAws?: boolean
}

class FakeWorkstation implements Workstation {
  readonly calls: string[] = []
  private readonly state: State

  constructor(state: State = {}) {
    this.state = state
  }

  operatingSystem(): string {
    return 'darwin'
  }

  isContinuousIntegration(): boolean {
    return this.state.isContinuousIntegration ?? false
  }

  hasCommand(command: string): boolean {
    return (this.state.commands ?? ['aws', 'sops']).includes(command)
  }

  commandPath(): string | undefined {
    throw new Error('check-deploy-env never looks for where a command is')
  }

  executablesIn(): readonly Executable[] {
    throw new Error('check-deploy-env never lists a directory')
  }

  output(...command: readonly string[]): string {
    this.calls.push(command.join(' '))
    if (this.state.cannotReachAws) {
      throw new CommandFailedError(command)
    }
    return this.state.arn ?? ROLE_ARN
  }

  succeeds(...command: readonly string[]): boolean {
    this.calls.push(command.join(' '))
    return this.state.signedIn ?? true
  }
}

const LIVE_CONFIG =
  'stateBucket: a-bucket\nawsAccountId: 1\nregion: a\nbaseDomain: b\n'

const FILES: Readonly<Record<string, string>> = {
  '.env': 'DEPLOY_ENV=dev\n',
  'envs/dev/workstation-config.yaml': 'awsProfile: acme-dev\n',
  'envs/dev/workstation-secrets.enc.yaml': 'encrypted\n',
  'envs/dev/live-config.yaml': LIVE_CONFIG,
  'envs/staging/workstation-config.yaml': 'awsProfile: acme-staging\n',
  'envs/staging/live-config.yaml': LIVE_CONFIG,
}

function without(
  ...paths: readonly string[]
): (path: string) => string | undefined {
  return (path) => (paths.includes(path) ? undefined : FILES[path])
}

function inputs(
  overrides: Partial<DeployEnvironmentAccessInputs> = {},
): DeployEnvironmentAccessInputs {
  return {
    deployEnv: undefined,
    knownEnvironments: ['dev', 'staging'],
    read: without(),
    ...overrides,
  }
}

function problems(
  workstation: Workstation,
  opsInputs: DeployEnvironmentAccessInputs,
): string[] {
  return [...check(workstation, opsInputs)]
    .filter(({ isProblem }) => isProblem)
    .map(({ message }) => message)
}

describe('on a workstation', () => {
  it('has no problems when everything is ready', () => {
    expect(problems(new FakeWorkstation(), inputs())).toEqual([])
  })

  it('says to select one, and looks no further, without a selection', () => {
    const workstation = new FakeWorkstation()

    const found = problems(workstation, inputs({ read: without('.env') }))

    expect(found).toHaveLength(1)
    expect(found[0]).toContain('mise select-deploy-env <name>')
    expect(workstation.calls).toEqual([])
  })

  it('names the tools that are missing too, without a selection', () => {
    const found = problems(
      new FakeWorkstation({ commands: [] }),
      inputs({ read: without('.env') }),
    )

    expect(found).toEqual([
      expect.stringContaining('mise select-deploy-env <name>'),
      expect.stringContaining('aws is unavailable'),
      expect.stringContaining('sops is unavailable'),
    ])
  })

  // `mise prep-secrets` creates the secrets file only for someone who has the config.
  it('names the config before the secrets, which need it', () => {
    const found = problems(
      new FakeWorkstation(),
      inputs({
        read: without(
          'envs/dev/workstation-config.yaml',
          'envs/dev/workstation-secrets.enc.yaml',
        ),
      }),
    )

    expect(found).toEqual([
      expect.stringContaining('envs/example/workstation-config.yaml'),
      expect.stringContaining('mise prep-secrets'),
    ])
  })

  it.each(['aws', 'sops'])('names %s when it is missing', (tool) => {
    const found = problems(
      new FakeWorkstation({
        commands: ['aws', 'sops'].filter((name) => name !== tool),
      }),
      inputs(),
    )

    expect(found).toEqual([expect.stringContaining(`${tool} is unavailable`)])
  })

  it('names the secrets file of the deploy environment', () => {
    const found = problems(
      new FakeWorkstation(),
      inputs({ deployEnv: 'staging' }),
    )

    expect(found).toEqual([
      expect.stringContaining('envs/staging/workstation-secrets.enc.yaml'),
    ])
  })

  it('names a target folder that does not exist', () => {
    const found = problems(new FakeWorkstation(), inputs({ deployEnv: 'prod' }))

    expect(found).toEqual([
      "There's no envs/prod folder. These exist: dev, staging.",
    ])
  })

  it('names the example to copy when the workstation config is missing', () => {
    const workstation = new FakeWorkstation()

    const found = problems(
      workstation,
      inputs({ read: without('envs/dev/workstation-config.yaml') }),
    )

    expect(found).toEqual([
      expect.stringContaining('envs/example/workstation-config.yaml'),
    ])
    expect(workstation.calls).toEqual([])
  })

  it('names a live config that is missing', () => {
    expect(
      problems(
        new FakeWorkstation(),
        inputs({ read: without('envs/dev/live-config.yaml') }),
      ),
    ).toEqual([expect.stringContaining('envs/dev/live-config.yaml')])
  })

  it('checks the profile, and names prep-session if it has expired', () => {
    const workstation = new FakeWorkstation({ signedIn: false })

    expect(problems(workstation, inputs())).toEqual([
      "The AWS profile acme-dev isn't signed in. Sign in with: mise prep-session",
    ])
    expect(workstation.calls).toEqual([
      'aws sts get-caller-identity --profile acme-dev',
    ])
  })

  it('reports missing aws once, and never runs it', () => {
    const workstation = new FakeWorkstation({ commands: ['sops'] })

    expect(problems(workstation, inputs())).toHaveLength(1)
    expect(workstation.calls).toEqual([])
  })
})

describe('in CI', () => {
  const ci = inputs({ read: without('.env'), deployEnv: 'dev' })

  function inCi(state: State = {}): FakeWorkstation {
    return new FakeWorkstation({ isContinuousIntegration: true, ...state })
  }

  it('has no problems as the environment’s deploy role', () => {
    expect(problems(inCi({ commands: ['aws'] }), ci)).toEqual([])
  })

  it('needs DEPLOY_ENV', () => {
    expect(problems(inCi(), { ...ci, deployEnv: undefined })).toEqual([
      expect.stringContaining('DEPLOY_ENV'),
    ])
  })

  it('needs the AWS CLI', () => {
    expect(problems(inCi({ commands: [] }), ci)).toEqual([
      expect.stringContaining('aws is unavailable'),
    ])
  })

  it('needs none of the files that git ignores', () => {
    expect(
      problems(inCi(), {
        ...ci,
        read: without(
          '.env',
          'envs/dev/workstation-config.yaml',
          'envs/dev/workstation-secrets.enc.yaml',
        ),
      }),
    ).toEqual([])
  })

  it('still needs the live config', () => {
    expect(
      problems(inCi(), {
        ...ci,
        read: without('.env', 'envs/dev/live-config.yaml'),
      }),
    ).toEqual([expect.stringContaining('envs/dev/live-config.yaml')])
  })

  it('refuses another environment’s role', () => {
    const found = problems(
      inCi({
        arn: 'arn:aws:sts::1:assumed-role/b2c-starter-prod-deploy/GitHubActions',
      }),
      ci,
    )

    expect(found).toEqual([
      expect.stringContaining('rather than b2c-starter-dev-deploy'),
    ])
  })

  it('refuses a role whose name only starts the same way', () => {
    expect(
      problems(
        inCi({
          arn: 'arn:aws:sts::1:assumed-role/b2c-starter-dev-deploy-old/s',
        }),
        ci,
      ),
    ).toHaveLength(1)
  })

  it('says so when it is not signed in', () => {
    expect(problems(inCi({ cannotReachAws: true }), ci)).toEqual([
      "CI isn't signed in to AWS, as b2c-starter-dev-deploy.",
    ])
  })
})

describe('main', () => {
  function run(
    workstation: Workstation,
    opsInputs: DeployEnvironmentAccessInputs,
  ): ScriptRun {
    return runRecorded((terminal) =>
      main([], workstation, () => opsInputs, terminal),
    )
  }

  it('exits nonzero, naming the fix', () => {
    const result = run(new FakeWorkstation({ signedIn: false }), inputs())

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('mise prep-session')
  })
})
