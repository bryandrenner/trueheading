import { describe, expect, it } from 'vitest'
import type { DeployInputs } from './deploy-runner.ts'
import { main } from './migrate-database.ts'
import type { DeployHost } from './task-definitions.ts'
import { CommandFailedError, type Terminal } from './workstation.ts'

const COMMIT = 'abc123'
const REPOSITORY =
  '012345678901.dkr.ecr.us-east-1.amazonaws.com/b2c-starter-db-migrator'
const NEW_IMAGE = `${REPOSITORY}:${COMMIT}`
const FAMILY = 'b2c-starter-dev-db-migrator'
const LATEST_ARN = `arn:aws:ecs:us-east-1:012345678901:task-definition/${FAMILY}:7`
const REGISTERED_ARN = `arn:aws:ecs:us-east-1:012345678901:task-definition/${FAMILY}:8`
const TASK_ARN =
  'arn:aws:ecs:us-east-1:012345678901:task/b2c-starter-dev/0123456789'

interface HostState {
  latestImage?: string
  latest?: unknown
  /** What run-task returns. */
  started?: unknown
  /** What each describe-tasks returns, in turn. The last one repeats. */
  tasks?: readonly unknown[]
  subnets?: unknown
  /** The AWS subcommand that fails. */
  failing?: string
}

function definition(image: string): object {
  return {
    family: FAMILY,
    taskDefinitionArn: LATEST_ARN,
    revision: 7,
    containerDefinitions: [{ name: 'db-migrator', image }],
  }
}

function stopped(fields: object = {}, container: object = {}): object {
  return {
    lastStatus: 'STOPPED',
    containers: [{ name: 'db-migrator', exitCode: 0, ...container }],
    ...fields,
  }
}

function hostIn(state: HostState = {}): {
  host: DeployHost
  calls: (readonly string[])[]
  sleeps: number[]
} {
  const calls: (readonly string[])[] = []
  const sleeps: number[] = []
  const tasks = [...(state.tasks ?? [stopped()])]
  let now = 0

  const aws = (...args: readonly string[]): unknown => {
    calls.push(args)
    const [, subcommand] = args
    if (subcommand === state.failing) {
      throw new CommandFailedError(['aws', ...args.slice(0, 2)])
    }
    switch (subcommand) {
      case 'describe-repositories':
        return REPOSITORY
      case 'describe-task-definition':
        return (
          state.latest ?? definition(state.latestImage ?? `${REPOSITORY}:old`)
        )
      case 'register-task-definition':
        return REGISTERED_ARN
      case 'describe-vpcs':
        return 'vpc-1'
      case 'describe-subnets':
        return 'subnets' in state ? state.subnets : ['subnet-a', 'subnet-b']
      case 'describe-security-groups':
        return 'sg-1'
      case 'run-task':
        return 'started' in state
          ? state.started
          : { tasks: [{ taskArn: TASK_ARN }], failures: [] }
      case 'describe-tasks':
        return tasks.length > 1 ? tasks.shift() : tasks[0]
      default:
        return {}
    }
  }

  return {
    calls,
    sleeps,
    host: {
      headCommit: () => COMMIT,
      aws,
      now: () => now,
      sleep: (milliseconds) => {
        sleeps.push(milliseconds)
        now += milliseconds
      },
    },
  }
}

const ON_A_WORKSTATION: DeployInputs = {
  deployEnv: 'dev',
  isContinuousIntegration: false,
  knownEnvironments: ['dev'],
  read: () => 'awsProfile: acme-dev\n',
  ask: () => 'dev',
}

function run(
  host: DeployHost,
  args: readonly string[] = ['db-migrator'],
  inputs: DeployInputs = ON_A_WORKSTATION,
): { exitCode: number; stdout: string; stderr: string } {
  const out: string[] = []
  const err: string[] = []
  const terminal: Terminal = {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  }
  const exitCode = main(
    args,
    () => inputs,
    () => host,
    terminal,
  )
  return { exitCode, stdout: out.join('\n'), stderr: err.join('\n') }
}

function subcommands(calls: readonly (readonly string[])[]): string[] {
  return calls.map((call) => call[1] ?? '')
}

function callTo(
  calls: readonly (readonly string[])[],
  subcommand: string,
): readonly string[] {
  const call = calls.find((candidate) => candidate[1] === subcommand)
  if (call === undefined) {
    throw new Error(`Nothing called ${subcommand}.`)
  }
  return call
}

describe('a run of a new image', () => {
  it('registers it, runs it, and waits until it stops', () => {
    const { host, calls } = hostIn()

    const result = run(host)

    expect(result.exitCode).toBe(0)
    expect(subcommands(calls)).toEqual([
      'describe-repositories',
      'describe-task-definition',
      'register-task-definition',
      'describe-vpcs',
      'describe-subnets',
      'describe-security-groups',
      'run-task',
      'describe-tasks',
    ])
    expect(result.stdout).toContain('The database is up to date')
  })

  it('registers only the image’s change, leaving out what registering refuses', () => {
    const { host, calls } = hostIn()

    run(host)

    const call = callTo(calls, 'register-task-definition')
    expect(
      JSON.parse(call[call.indexOf('--cli-input-json') + 1] ?? ''),
    ).toEqual({
      family: FAMILY,
      containerDefinitions: [{ name: 'db-migrator', image: NEW_IMAGE }],
    })
  })

  it('runs what it registered, in the environment’s cluster', () => {
    const { host, calls } = hostIn()

    run(host)

    expect(callTo(calls, 'run-task')).toEqual(
      expect.arrayContaining([
        '--cluster',
        'b2c-starter-dev',
        '--task-definition',
        REGISTERED_ARN,
      ]),
    )
  })

  it('runs in the private subnets and its own security group, with no public IP', () => {
    const { host, calls } = hostIn()

    run(host)

    expect(callTo(calls, 'describe-vpcs')).toContain(
      'Name=tag:Name,Values=b2c-starter-dev',
    )
    expect(callTo(calls, 'describe-subnets')).toEqual(
      expect.arrayContaining([
        'Name=vpc-id,Values=vpc-1',
        'Name=tag:Tier,Values=private',
      ]),
    )
    expect(callTo(calls, 'describe-security-groups')).toEqual(
      expect.arrayContaining([
        'Name=vpc-id,Values=vpc-1',
        `Name=group-name,Values=${FAMILY}`,
      ]),
    )
    expect(callTo(calls, 'run-task')).toContain(
      'awsvpcConfiguration={subnets=[subnet-a,subnet-b],securityGroups=[sg-1],assignPublicIp=DISABLED}',
    )
  })

  it('has the task carry its task definition’s tags, for the budget', () => {
    const { host, calls } = hostIn()

    run(host)

    expect(callTo(calls, 'run-task')).toEqual(
      expect.arrayContaining([
        '--enable-ecs-managed-tags',
        '--propagate-tags',
        'TASK_DEFINITION',
      ]),
    )
  })
})

describe('a second run for the same commit', () => {
  it('registers nothing, and runs the task again, which applies nothing', () => {
    const { host, calls } = hostIn({ latestImage: NEW_IMAGE })

    const result = run(host)

    expect(result.exitCode).toBe(0)
    expect(subcommands(calls)).not.toContain('register-task-definition')
    expect(callTo(calls, 'run-task')).toEqual(
      expect.arrayContaining(['--task-definition', LATEST_ARN]),
    )
  })
})

describe('waiting', () => {
  it('keeps polling until the task stops', () => {
    const { host, sleeps } = hostIn({
      tasks: [
        { lastStatus: 'PROVISIONING', containers: [] },
        { lastStatus: 'RUNNING', containers: [{ name: 'db-migrator' }] },
        stopped(),
      ],
    })

    const result = run(host)

    expect(result.exitCode).toBe(0)
    expect(sleeps).toEqual([10_000, 10_000])
    expect(result.stdout).toContain('    RUNNING')
  })

  it('stops a task that overruns, and fails', () => {
    const { host, calls, sleeps } = hostIn({
      tasks: [{ lastStatus: 'RUNNING', containers: [] }],
    })

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(sleeps).toHaveLength(90)
    expect(callTo(calls, 'stop-task')).toEqual(
      expect.arrayContaining(['--task', TASK_ARN]),
    )
    expect(result.stderr).toContain("wasn't done within 900 seconds")
    expect(result.stderr).toContain(`/ecs/${FAMILY}`)
  })
})

describe('a failed migration', () => {
  it('fails, naming the exit code and where the output is', () => {
    const { host } = hostIn({
      tasks: [
        stopped(
          { stoppedReason: 'Essential container exited' },
          { exitCode: 1 },
        ),
      ],
    })

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('failed, with exit code 1')
    expect(result.stderr).toContain('Essential container exited')
    expect(result.stderr).toContain(
      `mise aws logs tail /ecs/${FAMILY} --since 1h`,
    )
    expect(result.stdout).not.toContain('up to date')
  })

  it('fails if the container never ran, saying why', () => {
    const { host } = hostIn({
      tasks: [
        stopped(
          { stoppedReason: 'CannotPullContainerError' },
          { exitCode: undefined, reason: 'pull access denied' },
        ),
      ],
    })

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('stopped without running it')
    expect(result.stderr).toContain('CannotPullContainerError')
    expect(result.stderr).toContain('pull access denied')
  })

  it('ignores any other container’s exit code', () => {
    const { host } = hostIn({
      tasks: [
        {
          lastStatus: 'STOPPED',
          containers: [
            { name: 'collector', exitCode: 0 },
            { name: 'db-migrator', exitCode: 3 },
          ],
        },
      ],
    })

    expect(run(host).exitCode).toBe(1)
  })
})

describe('what stops it before anything runs', () => {
  it('fails, saying why, if ECS can’t place the task', () => {
    const { host, calls } = hostIn({
      started: { tasks: [], failures: [{ reason: 'RESOURCE:MEMORY' }] },
    })

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('RESOURCE:MEMORY')
    expect(subcommands(calls)).not.toContain('describe-tasks')
  })

  it.each([
    ['no container by that name', [{ name: 'other', image: 'x' }]],
    ['no containers', undefined],
  ])('fails with %s', (_, containerDefinitions) => {
    const { host, calls } = hostIn({ latest: { containerDefinitions } })

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('exactly one container named db-migrator')
    expect(subcommands(calls)).not.toContain('run-task')
  })

  it.each([
    'describe-repositories',
    'describe-task-definition',
    'register-task-definition',
    'describe-vpcs',
    'describe-subnets',
    'describe-security-groups',
    'run-task',
    'describe-tasks',
  ])('fails, naming the command, if %s fails', (subcommand) => {
    const { host } = hostIn({ failing: subcommand })

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toMatch(
      new RegExp(`This command failed: aws (ecr|ecs|ec2) ${subcommand}$`),
    )
  })

  it.each([
    ['no subnets', { subnets: [] }],
    ['subnets that aren’t strings', { subnets: [1] }],
    ['a run-task answer that isn’t an object', { started: 'nonsense' }],
    ['a task that isn’t an object', { tasks: ['nonsense'] }],
    ['a task with no status', { tasks: [{ containers: [] }] }],
  ])('fails on %s, rather than guessing', (_, state: HostState) => {
    const { host } = hostIn(state)

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('This command failed')
  })

  it('fails on a latest revision with no ARN, if it needn’t register', () => {
    const { host, calls } = hostIn({
      latest: {
        containerDefinitions: [{ name: 'db-migrator', image: NEW_IMAGE }],
      },
    })

    expect(run(host).exitCode).toBe(1)
    expect(subcommands(calls)).not.toContain('run-task')
  })
})

describe('main', () => {
  it.each([[[]], [['db-migrator', 'dev']], [['Not-A-Name']]])(
    'refuses %j, calling nothing',
    (args: string[]) => {
      const { host, calls } = hostIn()

      expect(run(host, args).exitCode).toBe(2)
      expect(calls).toEqual([])
    },
  )

  it('prints its usage with --help', () => {
    const { host, calls } = hostIn()

    const result = run(host, ['--help'])

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Usage:')
    expect(calls).toEqual([])
  })
})

// deploy.test.ts covers how the deploy scripts find and confirm the environment.
describe('the deploy environment', () => {
  it('is confirmed first, naming what the run changes', () => {
    const { host } = hostIn()
    const questions: string[] = []

    const result = run(host, ['db-migrator'], {
      ...ON_A_WORKSTATION,
      ask: (question) => {
        questions.push(question)
        return 'dev'
      },
    })

    expect(result.exitCode).toBe(0)
    expect(questions).toEqual([
      'This migrates the database in the dev deploy environment. Type dev to continue: ',
    ])
  })

  it('cancels the run, calling nothing, unless it’s confirmed', () => {
    const { host, calls } = hostIn()

    const result = run(host, ['db-migrator'], {
      ...ON_A_WORKSTATION,
      ask: () => 'no',
    })

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toBe('Cancelled, so nothing changed in dev.')
    expect(calls).toEqual([])
  })
})
