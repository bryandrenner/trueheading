import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DeployInputs } from './deploy-runner.ts'
import { main } from './deploy.ts'
import { type DeployHost, hostOfThisProcess } from './task-definitions.ts'
import { CommandFailedError, type Terminal } from './workstation.ts'

const COMMIT = 'abc123'
const REPOSITORY =
  '012345678901.dkr.ecr.us-east-1.amazonaws.com/b2c-starter-api'
const NEW_IMAGE = `${REPOSITORY}:${COMMIT}`
const OLD_IMAGE = `${REPOSITORY}:old`
const FAMILY = 'b2c-starter-dev-api'
const CURRENT_ARN = `arn:aws:ecs:us-east-1:012345678901:task-definition/${FAMILY}:7`
const REGISTERED_ARN = `arn:aws:ecs:us-east-1:012345678901:task-definition/${FAMILY}:8`

interface HostState {
  /** What each describe-services returns, in turn. The last one repeats. */
  services?: readonly unknown[]
  latest?: unknown
  current?: unknown
  repositoryUri?: unknown
  registeredArn?: unknown
  /** The AWS subcommand that fails. */
  failing?: string
}

function definition(image: string, fields: object = {}): object {
  return {
    family: FAMILY,
    cpu: '256',
    containerDefinitions: [{ name: 'api', image, essential: true }],
    ...fields,
  }
}

// What describe-task-definition adds, which register-task-definition refuses.
const READ_ONLY_FIELDS = {
  taskDefinitionArn: CURRENT_ARN,
  revision: 7,
  status: 'ACTIVE',
  requiresAttributes: [{ name: 'ecs.capability.execution-role-awslogs' }],
  compatibilities: ['EC2', 'FARGATE'],
  registeredAt: '2026-11-04T10:00:00-06:00',
  registeredBy: 'arn:aws:iam::012345678901:role/deploy',
  deregisteredAt: '2026-11-04T11:00:00-06:00',
}

function service(fields: object = {}, deployment: object = {}): object {
  return {
    taskDefinition: CURRENT_ARN,
    deployments: [
      {
        status: 'PRIMARY',
        taskDefinition: REGISTERED_ARN,
        rolloutState: 'COMPLETED',
        ...deployment,
      },
    ],
    runningCount: 2,
    desiredCount: 2,
    events: [],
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
  const services = [...(state.services ?? [service()])]
  let now = 0

  const aws = (...args: readonly string[]): unknown => {
    calls.push(args)
    const [, subcommand] = args
    if (subcommand === state.failing) {
      throw new CommandFailedError(['aws', ...args.slice(0, 2)])
    }
    switch (subcommand) {
      case 'describe-repositories':
        return 'repositoryUri' in state ? state.repositoryUri : REPOSITORY
      case 'describe-services':
        return services.length > 1 ? services.shift() : services[0]
      case 'describe-task-definition':
        return args[3] === FAMILY
          ? (state.latest ?? definition(OLD_IMAGE, READ_ONLY_FIELDS))
          : (state.current ?? definition(OLD_IMAGE, READ_ONLY_FIELDS))
      case 'register-task-definition':
        return 'registeredArn' in state ? state.registeredArn : REGISTERED_ARN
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
  knownEnvironments: ['dev', 'staging'],
  read: () => 'awsProfile: acme-dev\n',
  ask: () => 'dev',
}

function run(
  host: DeployHost,
  args: readonly string[] = ['api'],
  inputs: DeployInputs = ON_A_WORKSTATION,
): {
  exitCode: number
  stdout: string
  stderr: string
  awsProfiles: (string | undefined)[]
} {
  const out: string[] = []
  const err: string[] = []
  const awsProfiles: (string | undefined)[] = []
  const terminal: Terminal = {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  }
  const exitCode = main(
    args,
    () => inputs,
    (awsProfile) => {
      awsProfiles.push(awsProfile)
      return host
    },
    terminal,
  )
  return {
    exitCode,
    stdout: out.join('\n'),
    stderr: err.join('\n'),
    awsProfiles,
  }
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

function registeredDefinition(calls: readonly (readonly string[])[]): unknown {
  const call = callTo(calls, 'register-task-definition')
  return JSON.parse(call[call.indexOf('--cli-input-json') + 1] ?? '')
}

describe('a rollout of a new image', () => {
  it('registers it, points the service at it, and waits', () => {
    const { host, calls } = hostIn()

    const result = run(host)

    expect(result.exitCode).toBe(0)
    expect(subcommands(calls)).toEqual([
      'describe-repositories',
      'describe-services',
      'describe-task-definition',
      'describe-task-definition',
      'register-task-definition',
      'update-service',
      'describe-services',
    ])
    expect(result.stdout).toContain(
      `==> b2c-starter-dev-api is stable, with 2 of 2 tasks running ${REGISTERED_ARN}`,
    )
  })

  it('looks in the registry and the cluster that the deployable names', () => {
    const { host, calls } = hostIn()

    run(host)

    expect(callTo(calls, 'describe-repositories')).toContain('b2c-starter-api')
    expect(callTo(calls, 'describe-services')).toEqual(
      expect.arrayContaining([
        '--cluster',
        'b2c-starter-dev',
        '--services',
        FAMILY,
      ]),
    )
  })

  it('copies the family’s latest revision, not the service’s', () => {
    const { host, calls } = hostIn({
      latest: definition(OLD_IMAGE, { cpu: '512' }),
      current: definition(OLD_IMAGE, { cpu: '256' }),
      services: [service(), service()],
    })

    run(host)

    expect(registeredDefinition(calls)).toEqual(
      definition(NEW_IMAGE, { cpu: '512' }),
    )
  })

  it('compares the service’s own revision with the latest', () => {
    const { host, calls } = hostIn()

    run(host)

    const looked = calls
      .filter((call) => call[1] === 'describe-task-definition')
      .map((call) => call[3])
    expect(looked).toEqual([FAMILY, CURRENT_ARN])
  })

  it('leaves out what registering a task definition refuses', () => {
    const { host, calls } = hostIn()

    run(host)

    expect(registeredDefinition(calls)).toEqual(definition(NEW_IMAGE))
  })

  it('changes only the image of the deployable’s container', () => {
    const sidecar = { name: 'collector', image: 'collector:1' }
    const { host, calls } = hostIn({
      latest: {
        containerDefinitions: [
          { name: 'api', image: OLD_IMAGE, cpu: 128 },
          sidecar,
        ],
      },
    })

    run(host)

    expect(registeredDefinition(calls)).toEqual({
      containerDefinitions: [
        { name: 'api', image: NEW_IMAGE, cpu: 128 },
        sidecar,
      ],
    })
  })

  it('tags what it registers, so it’s found with the environment', () => {
    const { host, calls } = hostIn()

    run(host)

    expect(callTo(calls, 'register-task-definition')).toEqual(
      expect.arrayContaining([
        '--tags',
        'key=Project,value=b2c-starter',
        'key=Environment,value=dev',
        'key=ManagedBy,value=deploy-workflow',
      ]),
    )
  })

  it('points the service at what it registered', () => {
    const { host, calls } = hostIn()

    run(host)

    expect(callTo(calls, 'update-service')).toEqual([
      'ecs',
      'update-service',
      '--cluster',
      'b2c-starter-dev',
      '--service',
      FAMILY,
      '--task-definition',
      REGISTERED_ARN,
    ])
  })
})

describe('a rollout of what the service already runs', () => {
  const running = service(
    {},
    { taskDefinition: CURRENT_ARN, rolloutState: 'COMPLETED' },
  )

  it('registers and changes nothing, and only waits and checks', () => {
    const { host, calls } = hostIn({
      latest: definition(NEW_IMAGE, READ_ONLY_FIELDS),
      current: definition(NEW_IMAGE, READ_ONLY_FIELDS),
      services: [running],
    })

    const result = run(host)

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain(`already runs ${NEW_IMAGE}`)
    expect(subcommands(calls)).not.toContain('register-task-definition')
    expect(subcommands(calls)).not.toContain('update-service')
  })

  it('ignores the order of the keys', () => {
    const { host, calls } = hostIn({
      latest: definition(NEW_IMAGE),
      current: {
        containerDefinitions: [
          { essential: true, image: NEW_IMAGE, name: 'api' },
        ],
        cpu: '256',
        family: FAMILY,
      },
      services: [running],
    })

    expect(run(host).exitCode).toBe(0)

    expect(subcommands(calls)).not.toContain('register-task-definition')
  })

  it('registers if anything but the image differs', () => {
    const { host, calls } = hostIn({
      latest: definition(NEW_IMAGE, { cpu: '512' }),
      current: definition(NEW_IMAGE),
    })

    run(host)

    expect(subcommands(calls)).toContain('register-task-definition')
  })
})

describe('waiting', () => {
  const initial = service()

  function deploying(fields: object = {}, deployment: object = {}): object {
    return service(fields, { rolloutState: 'IN_PROGRESS', ...deployment })
  }

  it.each([
    ['the rollout is in progress', deploying()],
    [
      'the previous version’s tasks remain',
      service({
        deployments: [
          {
            status: 'PRIMARY',
            taskDefinition: REGISTERED_ARN,
            rolloutState: 'COMPLETED',
          },
          { status: 'ACTIVE', taskDefinition: CURRENT_ARN },
        ],
      }),
    ],
    ['too few tasks run', service({ runningCount: 1 })],
  ])('keeps polling while %s', (_, state) => {
    const { host, sleeps } = hostIn({
      services: [initial, state, service()],
    })

    const result = run(host)

    expect(result.exitCode).toBe(0)
    expect(sleeps).toEqual([15_000])
  })

  it('reports its progress', () => {
    const { host } = hostIn({
      services: [initial, deploying({ runningCount: 1 }), service()],
    })

    expect(run(host).stdout).toContain(
      '    IN_PROGRESS: 1 of 2 tasks running, 1 deployments',
    )
  })

  it('fails with the events if the service rolled back', () => {
    const { host, sleeps } = hostIn({
      services: [
        initial,
        service(
          { events: [{ createdAt: 'then', message: 'task failed to start' }] },
          { taskDefinition: CURRENT_ARN },
        ),
      ],
    })

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain(
      `b2c-starter-dev-api rolled back to ${CURRENT_ARN}`,
    )
    expect(result.stderr).toContain('task failed to start')
    expect(sleeps).toEqual([])
  })

  it('fails if a rolled-back service would otherwise look stable', () => {
    const { host } = hostIn({
      services: [
        initial,
        service({}, { taskDefinition: CURRENT_ARN, rolloutState: 'COMPLETED' }),
      ],
    })

    expect(run(host).exitCode).toBe(1)
  })

  it('fails with the events if the rollout failed', () => {
    const { host } = hostIn({
      services: [
        initial,
        service(
          { events: [{ createdAt: 'then', message: 'unhealthy' }] },
          { rolloutState: 'FAILED' },
        ),
      ],
    })

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain(`The rollout of ${REGISTERED_ARN} failed.`)
    expect(result.stderr).toContain('unhealthy')
  })

  it('shows only the latest events', () => {
    const events = Array.from({ length: 12 }, (_, index) => ({
      createdAt: 'then',
      message: `event-${String(index)}.`,
    }))
    const { host } = hostIn({
      services: [initial, service({ events }, { rolloutState: 'FAILED' })],
    })

    const { stderr } = run(host)

    expect(stderr).toContain('event-9.')
    expect(stderr).not.toContain('event-10.')
  })

  it('gives up after 900 seconds, with the events', () => {
    const { host, sleeps } = hostIn({
      services: [
        initial,
        deploying({ events: [{ createdAt: 'then', message: 'still going' }] }),
      ],
    })

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain("wasn't stable within 900 seconds")
    expect(result.stderr).toContain('still going')
    expect(sleeps).toHaveLength(60)
  })

  it('fails if the service disappears', () => {
    const { host } = hostIn({ services: [initial, null] })

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('no longer exists')
  })

  it('treats a service with no primary deployment as rolled back', () => {
    const { host } = hostIn({
      services: [initial, service({ deployments: [] })],
    })

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('rolled back to no task definition')
  })
})

describe('what stops a rollout before it changes anything', () => {
  it('names the fix if the service doesn’t exist', () => {
    const { host, calls } = hostIn({ services: [null] })

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('Apply apps/api/infra first')
    expect(subcommands(calls)).toEqual([
      'describe-repositories',
      'describe-services',
    ])
  })

  it.each([
    ['no container by that name', [{ name: 'other', image: 'x' }]],
    [
      'two containers by that name',
      [
        { name: 'api', image: 'x' },
        { name: 'api', image: 'y' },
      ],
    ],
    ['no containers', undefined],
  ])('fails with %s', (_, containerDefinitions) => {
    const { host, calls } = hostIn({ latest: { containerDefinitions } })

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('exactly one container named api')
    expect(subcommands(calls)).not.toContain('register-task-definition')
  })

  it.each([
    'describe-repositories',
    'describe-services',
    'describe-task-definition',
    'register-task-definition',
    'update-service',
  ])('fails, naming the command, if %s fails', (subcommand) => {
    const { host } = hostIn({ failing: subcommand })

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toMatch(
      new RegExp(`This command failed: aws (ecr|ecs) ${subcommand}$`),
    )
  })

  it.each([
    ['a repository that isn’t a string', { repositoryUri: null }],
    ['a service that isn’t an object', { services: ['nonsense'] }],
    ['a service missing its counts', { services: [{ taskDefinition: 'x' }] }],
    ['a task definition that isn’t an object', { latest: 'nonsense' }],
    ['an ARN that isn’t a string', { registeredArn: null }],
  ])('fails on %s, rather than guessing', (_, state: HostState) => {
    const { host, calls } = hostIn(state)

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('This command failed')
    expect(subcommands(calls)).not.toContain('update-service')
  })
})

describe('main', () => {
  it.each([
    [[]],
    [['api', 'dev']],
    [['Not-A-Name']],
    [['api; rm -rf x']],
    [['']],
  ])('refuses %j, calling nothing', (args: string[]) => {
    const { host, calls } = hostIn()

    expect(run(host, args).exitCode).toBe(2)
    expect(calls).toEqual([])
  })

  it('prints its usage with --help', () => {
    const { host, calls } = hostIn()

    const result = run(host, ['--help'])

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Usage:')
    expect(calls).toEqual([])
  })
})

describe('the deploy environment', () => {
  it('is the one that DEPLOY_ENV selects', () => {
    const { host, calls } = hostIn()

    run(host, ['api'], {
      ...ON_A_WORKSTATION,
      deployEnv: 'staging',
      ask: () => 'staging',
    })

    expect(callTo(calls, 'describe-services')).toContain('b2c-starter-staging')
  })

  it('is the one that .env selects, without DEPLOY_ENV', () => {
    const { host, calls } = hostIn()

    run(host, ['api'], {
      ...ON_A_WORKSTATION,
      deployEnv: undefined,
      read: (path) =>
        path === '.env' ? 'DEPLOY_ENV=staging\n' : 'awsProfile: acme-staging\n',
      ask: () => 'staging',
    })

    expect(callTo(calls, 'describe-services')).toContain('b2c-starter-staging')
  })

  it('stops the rollout, reaching no AWS, if none is selected', () => {
    const { host, calls } = hostIn()

    const result = run(host, ['api'], {
      ...ON_A_WORKSTATION,
      deployEnv: undefined,
      read: () => undefined,
    })

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('No deploy environment is selected.')
    expect(result.awsProfiles).toEqual([])
    expect(calls).toEqual([])
  })

  it('stops the rollout if envs/ has no such environment', () => {
    const { host, calls } = hostIn()

    const result = run(host, ['api'], {
      ...ON_A_WORKSTATION,
      deployEnv: 'nosuchenv',
    })

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain("There's no envs/nosuchenv folder.")
    expect(calls).toEqual([])
  })

  it('is confirmed first, naming what the rollout changes', () => {
    const { host } = hostIn()
    const questions: string[] = []

    const result = run(host, ['api'], {
      ...ON_A_WORKSTATION,
      ask: (question) => {
        questions.push(question)
        return 'dev\n'
      },
    })

    expect(result.exitCode).toBe(0)
    expect(questions).toEqual([
      'This rolls out api in the dev deploy environment. Type dev to continue: ',
    ])
  })

  it.each([['yes'], ['DEV'], [''], [undefined]])(
    'cancels the rollout, reaching no AWS, on the answer %j',
    (answer) => {
      const { host, calls } = hostIn()

      const result = run(host, ['api'], {
        ...ON_A_WORKSTATION,
        ask: () => answer,
      })

      expect(result.exitCode).toBe(1)
      expect(result.stderr).toBe('Cancelled, so nothing changed in dev.')
      expect(result.awsProfiles).toEqual([])
      expect(calls).toEqual([])
    },
  )

  it('isn’t confirmed in CI, where no one can answer', () => {
    const { host } = hostIn()
    const ask = vi.fn(() => undefined)

    const result = run(host, ['api'], {
      ...ON_A_WORKSTATION,
      isContinuousIntegration: true,
      ask,
    })

    expect(result.exitCode).toBe(0)
    expect(ask).not.toHaveBeenCalled()
  })
})

describe('the AWS credentials', () => {
  it('are the workstation’s profile for the deploy environment', () => {
    const { host } = hostIn()
    const read = vi.fn((path: string) =>
      path === 'envs/staging/workstation-config.yaml'
        ? 'awsProfile: acme-staging\n'
        : undefined,
    )

    const result = run(host, ['api'], {
      ...ON_A_WORKSTATION,
      deployEnv: 'staging',
      read,
      ask: () => 'staging',
    })

    expect(result.awsProfiles).toEqual(['acme-staging'])
  })

  it.each([
    ['is missing', undefined, "doesn't exist"],
    ['is invalid', 'other: value\n', 'awsProfile'],
  ])(
    'stop the rollout, reaching no AWS, if the workstation config %s',
    (_, contents, expected) => {
      const { host, calls } = hostIn()

      const result = run(host, ['api'], {
        ...ON_A_WORKSTATION,
        read: () => contents,
      })

      expect(result.exitCode).toBe(1)
      expect(result.stderr).toContain('envs/dev/workstation-config.yaml')
      expect(result.stderr).toContain(expected)
      expect(result.awsProfiles).toEqual([])
      expect(calls).toEqual([])
    },
  )

  it('are the process’s in CI, which needs no workstation config', () => {
    const { host } = hostIn()

    const result = run(host, ['api'], {
      ...ON_A_WORKSTATION,
      isContinuousIntegration: true,
      read: () => undefined,
    })

    expect(result.exitCode).toBe(0)
    expect(result.awsProfiles).toEqual([undefined])
  })
})

// The stand-in comes first on the PATH, so that this reaches no AWS account.
function withStandInAws<T>(script: string, use: (path: string) => T): T {
  const folder = mkdtempSync(join(tmpdir(), 'deploy-'))
  try {
    const aws = join(folder, 'aws')
    writeFileSync(aws, `#!/bin/sh\n${script}\n`)
    chmodSync(aws, 0o755)
    return use(`${folder}${delimiter}${process.env['PATH'] ?? ''}`)
  } finally {
    rmSync(folder, { recursive: true })
  }
}

describe('the AWS CLI, on this host', () => {
  const PRINT_PROFILE = 'printf \'"%s"\' "$AWS_PROFILE"'

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('runs as the profile, over one that the shell has set', () => {
    vi.stubEnv('AWS_PROFILE', 'from-the-shell')

    const profile = withStandInAws(PRINT_PROFILE, (path) => {
      vi.stubEnv('PATH', path)
      return hostOfThisProcess('from-the-config').aws('sts', 'whoami')
    })

    expect(profile).toBe('from-the-config')
  })

  it('leaves the process’s credentials alone without a profile', () => {
    vi.stubEnv('AWS_PROFILE', 'from-the-shell')

    const profile = withStandInAws(PRINT_PROFILE, (path) => {
      vi.stubEnv('PATH', path)
      return hostOfThisProcess(undefined).aws('sts', 'whoami')
    })

    expect(profile).toBe('from-the-shell')
  })
})

describe('the script', () => {
  const SCRIPT = fileURLToPath(new URL('./deploy.ts', import.meta.url))

  // CI's rules, since the workstation config is git-ignored, so may not exist.
  function runWithStandInAws(script: string): {
    status: number | null
    stderr: string
  } {
    return withStandInAws(script, (path) =>
      spawnSync(process.execPath, [SCRIPT, 'api'], {
        encoding: 'utf8',
        env: { ...process.env, CI: 'true', DEPLOY_ENV: 'dev', PATH: path },
      }),
    )
  }

  it('looks for the deploy environment in the real envs/ folder', () => {
    const result = withStandInAws('exit 255', (path) =>
      spawnSync(process.execPath, [SCRIPT, 'api'], {
        encoding: 'utf8',
        env: {
          ...process.env,
          CI: 'true',
          DEPLOY_ENV: 'nosuchenv',
          PATH: path,
        },
      }),
    )

    expect(result.status).toBe(1)
    expect(result.stderr).toContain("There's no envs/nosuchenv folder.")
  })

  it('names the subcommand that failed, and leaves the CLI’s own message', () => {
    const result = runWithStandInAws('echo "the CLI says why" >&2; exit 255')

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('the CLI says why')
    expect(result.stderr).toContain(
      'This command failed: aws ecr describe-repositories',
    )
  })

  it('fails if the CLI prints something other than JSON', () => {
    expect(runWithStandInAws('echo "not json"').status).toBe(1)
  })

  it('finds no service when the CLI prints nothing', () => {
    const result = runWithStandInAws(
      'case "$2" in describe-repositories) echo \'"uri"\';; esac',
    )

    expect(result.status).toBe(1)
    expect(result.stderr).toContain("There's no service")
  })
})
