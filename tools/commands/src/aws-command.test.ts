import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type AwsCommandHost, hostOfThisProcess, main } from './aws-command.ts'
import { CommandFailedError, type Terminal } from './workstation.ts'

const FILES: Readonly<Record<string, string>> = {
  '.env': 'DEPLOY_ENV=dev\n',
  'envs/dev/workstation-config.yaml': 'awsProfile: acme-dev\n',
  'envs/staging/workstation-config.yaml': 'awsProfile: acme-staging\n',
}

interface HostState extends Partial<AwsCommandHost> {
  exitCode?: number
  missingFiles?: readonly string[]
  cannotStart?: boolean
}

interface Run {
  args: readonly string[]
  awsProfile: string | undefined
}

function hostIn(state: HostState = {}): {
  host: AwsCommandHost
  runs: Run[]
} {
  const runs: Run[] = []
  return {
    runs,
    host: {
      deployEnv: undefined,
      isContinuousIntegration: false,
      knownEnvironments: ['dev', 'staging'],
      read: (path) =>
        (state.missingFiles ?? []).includes(path) ? undefined : FILES[path],
      run: (args, awsProfile) => {
        if (state.cannotStart === true) {
          throw new CommandFailedError(['aws', ...args.slice(0, 2)])
        }
        runs.push({ args, awsProfile })
        return state.exitCode ?? 0
      },
      ...state,
    },
  }
}

function run(
  args: readonly string[],
  host: AwsCommandHost,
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

const COMMAND = ['logs', 'tail', '/ecs/a b', '--since', '1h']

describe('on a workstation', () => {
  it('runs the command as the deploy environment’s profile', () => {
    const { host, runs } = hostIn()

    expect(run(COMMAND, host).exitCode).toBe(0)

    expect(runs).toEqual([{ args: COMMAND, awsProfile: 'acme-dev' }])
  })

  it('follows DEPLOY_ENV', () => {
    const { host, runs } = hostIn({ deployEnv: 'staging' })

    run(COMMAND, host)

    expect(runs[0]?.awsProfile).toBe('acme-staging')
  })

  it('says what it acts as on stderr, leaving stdout to the command', () => {
    const { host } = hostIn()

    const result = run(COMMAND, host)

    expect(result.stdout).toBe('')
    expect(result.stderr).toBe('==> aws as acme-dev in dev')
  })

  it('returns what the AWS CLI returned', () => {
    const { host } = hostIn({ exitCode: 254 })

    expect(run(COMMAND, host).exitCode).toBe(254)
  })

  it('names the file, running nothing, without a workstation config', () => {
    const { host, runs } = hostIn({
      missingFiles: ['envs/dev/workstation-config.yaml'],
    })

    const result = run(COMMAND, host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('envs/dev/workstation-config.yaml')
    expect(runs).toEqual([])
  })

  it('names the fix, running nothing, without a selection', () => {
    const { host, runs } = hostIn({ missingFiles: ['.env'] })

    const result = run(COMMAND, host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('mise select-deploy-env <name>')
    expect(runs).toEqual([])
  })

  it('names only the subcommand if the AWS CLI can’t start', () => {
    const { host } = hostIn({ cannotStart: true })

    const result = run(['secretsmanager', 'x', 'a-secret'], host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('This command failed: aws secretsmanager x')
    expect(result.stderr).not.toContain('a-secret')
  })
})

describe('in CI', () => {
  it('uses the process’s credentials, with no workstation config', () => {
    const { host, runs } = hostIn({
      isContinuousIntegration: true,
      deployEnv: 'dev',
      missingFiles: ['.env', 'envs/dev/workstation-config.yaml'],
    })

    const result = run(COMMAND, host)

    expect(result.exitCode).toBe(0)
    expect(result.stderr).toBe('==> aws in dev')
    expect(runs).toEqual([{ args: COMMAND, awsProfile: undefined }])
  })

  it('needs DEPLOY_ENV', () => {
    const { host, runs } = hostIn({ isContinuousIntegration: true })

    expect(run(COMMAND, host).exitCode).toBe(1)
    expect(runs).toEqual([])
  })
})

describe('main', () => {
  it('refuses no arguments, running nothing', () => {
    const { host, runs } = hostIn()

    const result = run([], host)

    expect(result.exitCode).toBe(2)
    expect(result.stderr).toContain('Usage:')
    expect(runs).toEqual([])
  })

  it.each([
    [['s3', 'ls', '--profile', 'other']],
    [['s3', 'ls', '--profile=other']],
  ])('refuses %j, which would choose another profile', (args: string[]) => {
    const { host, runs } = hostIn()

    const result = run(args, host)

    expect(result.exitCode).toBe(2)
    expect(result.stderr).toContain('run the AWS CLI directly')
    expect(runs).toEqual([])
  })

  it('prints its usage with --help', () => {
    const { host, runs } = hostIn()

    const result = run(['--help'], host)

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Usage:')
    expect(runs).toEqual([])
  })
})

// The stand-in comes first on the PATH, so that this reaches no AWS account.
function withStandInAws<T>(
  script: string,
  use: (path: string, folder: string) => T,
): T {
  const folder = mkdtempSync(join(tmpdir(), 'aws-command-'))
  try {
    writeFileSync(join(folder, 'aws'), `#!/bin/sh\n${script}\n`)
    chmodSync(join(folder, 'aws'), 0o755)
    return use(`${folder}${delimiter}${process.env['PATH'] ?? ''}`, folder)
  } finally {
    rmSync(folder, { recursive: true })
  }
}

describe('the AWS CLI, on this host', () => {
  const RECORD_PROFILE = 'printf "%s" "$AWS_PROFILE" > "$STAND_IN_LOG"'

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  function profileSeenBy(awsProfile: string | undefined): string {
    return withStandInAws(RECORD_PROFILE, (path, folder) => {
      const log = join(folder, 'log')
      vi.stubEnv('PATH', path)
      vi.stubEnv('STAND_IN_LOG', log)
      hostOfThisProcess().run(['sts', 'whoami'], awsProfile)
      return readFileSync(log, 'utf8')
    })
  }

  it('sets the profile when the shell has none', () => {
    vi.stubEnv('AWS_PROFILE', '')

    expect(profileSeenBy('from-the-config')).toBe('from-the-config')
  })

  it('sets the profile over another that the shell has', () => {
    vi.stubEnv('AWS_PROFILE', 'from-the-shell')

    expect(profileSeenBy('from-the-config')).toBe('from-the-config')
  })

  it('leaves the process’s credentials alone without a profile', () => {
    vi.stubEnv('AWS_PROFILE', 'from-the-shell')

    expect(profileSeenBy(undefined)).toBe('from-the-shell')
  })
})

describe('the script', () => {
  const SCRIPT = fileURLToPath(new URL('./aws-command.ts', import.meta.url))

  // CI's rules, since the workstation config is git-ignored, so may not exist.
  function runWithStandInAws(script: string): {
    status: number | null
    stdout: string
    stderr: string
  } {
    return withStandInAws(script, (path) =>
      spawnSync(process.execPath, [SCRIPT, 'logs', 'a b'], {
        encoding: 'utf8',
        env: { ...process.env, CI: 'true', DEPLOY_ENV: 'dev', PATH: path },
      }),
    )
  }

  it('leaves stdout to the AWS CLI, and keeps each argument whole', () => {
    const result = runWithStandInAws('printf "[%s]" "$@"')

    expect(result.status).toBe(0)
    expect(result.stdout).toBe('[logs][a b]')
    expect(result.stderr).toContain('==> aws in dev')
  })

  it('exits with the AWS CLI’s exit code', () => {
    expect(runWithStandInAws('exit 254').status).toBe(254)
  })
})
