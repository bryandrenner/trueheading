import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DeployInputs } from './deploy-runner.ts'
import { hostOfThisProcess, main, type PushImageHost } from './publish.ts'
import { CommandFailedError, type Terminal } from './workstation.ts'

const COMMIT = 'abc123'
const LOCAL_IMAGE = `b2c-starter-api:${COMMIT}`
const REPOSITORY_URI =
  '012345678901.dkr.ecr.us-east-1.amazonaws.com/b2c-starter-api'
const REMOTE_IMAGE = `${REPOSITORY_URI}:${COMMIT}`

interface HostState {
  uncommittedChanges?: string
  /** Which architecture Podman reports. Null means it has no such image. */
  architecture?: string | null
  isPushed?: boolean
  failsAt?: 'repositoryUri' | 'isPushed' | 'push'
}

const ON_A_WORKSTATION: DeployInputs = {
  deployEnv: 'dev',
  isContinuousIntegration: false,
  knownEnvironments: ['dev', 'staging'],
  read: () => 'awsProfile: acme-dev\n',
  ask: () => {
    throw new Error('Publishing asked to confirm the deploy environment.')
  },
}

function hostIn(state: HostState = {}): {
  host: PushImageHost
  calls: string[]
} {
  const calls: string[] = []
  const failIfAsked = (step: HostState['failsAt']): void => {
    if (state.failsAt === step) {
      throw new CommandFailedError(['aws', step ?? ''])
    }
  }
  return {
    calls,
    host: {
      uncommittedChanges: () => state.uncommittedChanges ?? '',
      headCommit: () => COMMIT,
      imageArchitecture: (image) => {
        calls.push(`inspect ${image}`)
        return state.architecture === undefined
          ? 'amd64'
          : (state.architecture ?? undefined)
      },
      repositoryUri: (repository) => {
        calls.push(`repository ${repository}`)
        failIfAsked('repositoryUri')
        return REPOSITORY_URI
      },
      isPushed: (repository, tag) => {
        calls.push(`is-pushed ${repository} ${tag}`)
        failIfAsked('isPushed')
        return state.isPushed ?? false
      },
      push: (localImage, remoteImage) => {
        calls.push(`push ${localImage} ${remoteImage}`)
        failIfAsked('push')
      },
    },
  }
}

function run(
  host: PushImageHost,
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

function pushed(calls: readonly string[]): string[] {
  return calls.filter((call) => call.startsWith('push '))
}

describe('pushing an image', () => {
  it('pushes HEAD’s local image to the deployable’s registry', () => {
    const { host, calls } = hostIn()

    const result = run(host)

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain(`==> Pushing ${REMOTE_IMAGE}`)
    expect(calls).toEqual([
      `inspect ${LOCAL_IMAGE}`,
      'repository b2c-starter-api',
      `is-pushed b2c-starter-api ${COMMIT}`,
      `push ${LOCAL_IMAGE} ${REMOTE_IMAGE}`,
    ])
  })

  it('pushes nothing if the registry already has the tag', () => {
    const { host, calls } = hostIn({ isPushed: true })

    const result = run(host)

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain(`${REMOTE_IMAGE} is already pushed`)
    expect(pushed(calls)).toEqual([])
  })
})

describe('what stops a push', () => {
  it('refuses uncommitted changes, since the tag names only HEAD', () => {
    const { host, calls } = hostIn({ uncommittedChanges: ' M some/file' })

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('uncommitted changes')
    expect(calls).toEqual([])
  })

  it('names how to build an image that Podman doesn’t have', () => {
    const { host, calls } = hostIn({ architecture: null })

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain(
      `Podman has no image ${LOCAL_IMAGE}. Build it with: nx package api`,
    )
    expect(pushed(calls)).toEqual([])
  })

  it('refuses an image for an architecture the services can’t run', () => {
    const { host, calls } = hostIn({ architecture: 'arm64' })

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('built for arm64')
    expect(result.stderr).toContain('run on amd64')
    expect(calls).toEqual([`inspect ${LOCAL_IMAGE}`])
  })

  it.each(['repositoryUri', 'isPushed', 'push'] as const)(
    'fails, naming the command, if %s fails',
    (step) => {
      const { host } = hostIn({ failsAt: step })

      const result = run(host)

      expect(result.exitCode).toBe(1)
      expect(result.stderr).toContain(`This command failed: aws ${step}`)
    },
  )
})

// deploy.test.ts covers how the deploy scripts find and confirm the environment.
describe('the deploy environment', () => {
  // Since publishing changes nothing that runs there. ON_A_WORKSTATION fails
  // any test that asks.
  it('isn’t confirmed', () => {
    const { host } = hostIn()

    expect(run(host).exitCode).toBe(0)
  })

  it('stops the push, reaching nothing, if none is selected', () => {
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
})

describe('the AWS credentials', () => {
  it('are the workstation’s profile for the deploy environment', () => {
    const { host } = hostIn()

    const result = run(host, ['api'], {
      ...ON_A_WORKSTATION,
      deployEnv: 'staging',
      read: (path) =>
        path === 'envs/staging/workstation-config.yaml'
          ? 'awsProfile: acme-staging\n'
          : undefined,
    })

    expect(result.awsProfiles).toEqual(['acme-staging'])
  })

  it('stop the push, reaching nothing, without a workstation config', () => {
    const { host, calls } = hostIn()

    const result = run(host, ['api'], {
      ...ON_A_WORKSTATION,
      read: () => undefined,
    })

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('envs/dev/workstation-config.yaml')
    expect(result.awsProfiles).toEqual([])
    expect(calls).toEqual([])
  })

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

describe('main', () => {
  it.each([
    [[]],
    [['api', 'dev']],
    [['Not-A-Name']],
    [['api; rm -rf x']],
    [['']],
  ])('refuses %j, doing nothing', (args: string[]) => {
    const { host, calls } = hostIn()

    expect(run(host, args).exitCode).toBe(2)
    expect(calls).toEqual([])
  })

  it('prints its usage with --help', () => {
    const { host } = hostIn()

    const result = run(host, ['--help'])

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Usage:')
  })
})

// Stand-ins come first on the PATH, so that this reaches no registry or account.
describe('the commands, on this host', () => {
  const AWS = `#!/bin/sh
echo "aws profile=$AWS_PROFILE $*" >> "$STAND_IN_LOG"
case "$2" in
  get-login-password) printf 'the-token\\n' ;;
  describe-repositories) printf '"%s"' "$STAND_IN_URI" ;;
  describe-images)
    echo "$STAND_IN_DESCRIBE_ERROR" >&2
    exit "$STAND_IN_DESCRIBE_EXIT"
    ;;
esac
`

  const PODMAN = `#!/bin/sh
echo "podman $*" >> "$STAND_IN_LOG"
case "$1" in
  login)
    echo "password=$(cat)" >> "$STAND_IN_LOG"
    while [ "$1" != --authfile ]; do shift; done
    echo "authfile holds $(cat "$2")" >> "$STAND_IN_LOG"
    ;;
  push) exit "$STAND_IN_PUSH_EXIT" ;;
  image) printf 'amd64\\n' ;;
esac
`

  function withStandIns<T>(use: (log: () => string) => T): {
    result: T
    temporaryFiles: string[]
  } {
    const folder = mkdtempSync(join(tmpdir(), 'publish-test-'))
    const temporary = join(folder, 'tmp')
    const logPath = join(folder, 'log')
    try {
      writeFileSync(logPath, '')
      for (const [name, script] of [
        ['aws', AWS],
        ['podman', PODMAN],
      ] as const) {
        writeFileSync(join(folder, name), script)
        chmodSync(join(folder, name), 0o755)
      }
      mkdirSync(temporary)
      vi.stubEnv('PATH', `${folder}${delimiter}${process.env['PATH'] ?? ''}`)
      vi.stubEnv('TMPDIR', temporary)
      vi.stubEnv('STAND_IN_LOG', logPath)
      vi.stubEnv('STAND_IN_URI', REPOSITORY_URI)
      const result = use(() => readFileSync(logPath, 'utf8'))
      return { result, temporaryFiles: readdirSync(temporary) }
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  }

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('logs in through stdin, as the profile, then removes the token', () => {
    vi.stubEnv('STAND_IN_PUSH_EXIT', '0')

    const { result: log, temporaryFiles } = withStandIns((read) => {
      hostOfThisProcess('from-the-config').push(LOCAL_IMAGE, REMOTE_IMAGE)
      return read()
    })

    expect(log).toContain('aws profile=from-the-config ecr get-login-password')
    expect(log).toContain('password=the-token')
    expect(log).toContain('authfile holds {}')
    expect(log).toContain(
      '--username AWS --password-stdin 012345678901.dkr.ecr.us-east-1.amazonaws.com',
    )
    expect(log).toContain(`${LOCAL_IMAGE} ${REMOTE_IMAGE}`)
    expect(
      log.split('\n').find((line) => line.startsWith('podman login')),
    ).not.toContain('the-token')
    expect(temporaryFiles).toEqual([])
  })

  it('removes the token if the push fails', () => {
    vi.stubEnv('STAND_IN_PUSH_EXIT', '1')

    const { result: thrown, temporaryFiles } = withStandIns(() => {
      try {
        hostOfThisProcess(undefined).push(LOCAL_IMAGE, REMOTE_IMAGE)
        return undefined
      } catch (error) {
        return error
      }
    })

    expect(thrown).toBeInstanceOf(CommandFailedError)
    expect(temporaryFiles).toEqual([])
  })

  it('finds a tag that the registry has', () => {
    vi.stubEnv('STAND_IN_DESCRIBE_EXIT', '0')
    vi.stubEnv('STAND_IN_DESCRIBE_ERROR', '')

    const { result } = withStandIns(() =>
      hostOfThisProcess(undefined).isPushed('b2c-starter-api', COMMIT),
    )

    expect(result).toBe(true)
  })

  it('tells a missing tag from any other failure', () => {
    vi.stubEnv('STAND_IN_DESCRIBE_EXIT', '254')
    vi.stubEnv(
      'STAND_IN_DESCRIBE_ERROR',
      'An error occurred (ImageNotFoundException) when calling DescribeImages',
    )

    const { result } = withStandIns(() =>
      hostOfThisProcess(undefined).isPushed('b2c-starter-api', COMMIT),
    )

    expect(result).toBe(false)
  })

  it('fails on any other error, rather than pushing', () => {
    vi.stubEnv('STAND_IN_DESCRIBE_EXIT', '254')
    vi.stubEnv('STAND_IN_DESCRIBE_ERROR', 'AccessDeniedException')
    const printed = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)

    const { result: thrown } = withStandIns(() => {
      try {
        return hostOfThisProcess(undefined).isPushed('b2c-starter-api', COMMIT)
      } catch (error) {
        return error
      }
    })

    expect(thrown).toBeInstanceOf(CommandFailedError)
    expect(printed).toHaveBeenCalledWith('AccessDeniedException')
    printed.mockRestore()
  })

  it('reads the repository’s URI and the image’s architecture', () => {
    const { result } = withStandIns(() => {
      const host = hostOfThisProcess(undefined)
      return [
        host.repositoryUri('b2c-starter-api'),
        host.imageArchitecture(LOCAL_IMAGE),
      ]
    })

    expect(result).toEqual([REPOSITORY_URI, 'amd64'])
  })
})
