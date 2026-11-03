import { describe, expect, it } from 'vitest'
import { main, type TofuHost } from './tofu.ts'
import type { Terminal } from './workstation.ts'
import { CommandFailedError } from './workstation.ts'

interface HostState {
  isContinuousIntegration?: boolean
  deployEnv?: string
  missingFiles?: readonly string[]
  noOpsSection?: boolean
  exitCodes?: readonly number[]
  cannotStart?: boolean
  cannotDecrypt?: boolean
}

interface Run {
  command: string
  environment: Readonly<Record<string, string>>
}

const SECRETS: Readonly<Record<string, Record<string, string>>> = {
  'envs/dev/workstation-secrets.enc.yaml': { TF_VAR_state_passphrase: 'p' },
  'envs/dev/live-obfuscated.enc.yaml': { TF_VAR_alert_emails: '["a@b.c"]' },
  'envs/staging/workstation-secrets.enc.yaml': {
    TF_VAR_state_passphrase: 'q',
  },
}

function hostIn(state: HostState = {}): {
  host: TofuHost
  runs: Run[]
  decrypted: string[]
} {
  const runs: Run[] = []
  const decrypted: string[] = []
  const exitCodes = [...(state.exitCodes ?? [])]
  const host: TofuHost = {
    localConfig: state.isContinuousIntegration
      ? { status: 'missing' }
      : {
          status: 'valid',
          settings: state.noOpsSection ? {} : { ops: { environment: 'dev' } },
        },
    deployEnv: state.deployEnv,
    isContinuousIntegration: state.isContinuousIntegration ?? false,
    knownEnvironments: ['dev', 'staging'],
    read: (path) => {
      if ((state.missingFiles ?? []).includes(path)) {
        return undefined
      }
      if (path.endsWith('/workstation-config.yaml')) {
        return path.includes('/dev/')
          ? 'awsProfile: acme-dev\n'
          : 'awsProfile: acme-staging\n'
      }
      if (path.endsWith('/live-config.yaml')) {
        return path.includes('/dev/')
          ? 'stateBucket: dev-bucket\n'
          : 'stateBucket: staging-bucket\n'
      }
      return 'exists'
    },
    decrypt: (path) => {
      decrypted.push(path)
      if (state.cannotDecrypt) {
        throw new CommandFailedError(['sops', 'decrypt', path])
      }
      return SECRETS[path] ?? {}
    },
    run: (command, environment) => {
      if (state.cannotStart) {
        throw new CommandFailedError(command)
      }
      runs.push({ command: command.join(' '), environment })
      return exitCodes.shift() ?? 0
    },
  }
  return { host, runs, decrypted }
}

function run(
  args: readonly string[],
  host: TofuHost,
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

const INIT =
  'tofu -chdir=infra/dns init -input=false -reconfigure -backend-config=bucket=dev-bucket -var-file=dev.tfvars'

describe('on a workstation', () => {
  it.each(['plan', 'apply', 'destroy'])(
    'initializes on the bucket in the live config, then runs %s',
    (action) => {
      const { host, runs } = hostIn()

      expect(run([action, 'infra/dns'], host).exitCode).toBe(0)

      expect(runs.map(({ command }) => command)).toEqual([
        INIT,
        `tofu -chdir=infra/dns ${action} -var-file=dev.tfvars`,
      ])
    },
  )

  it.each(['apply', 'destroy'])('never approves %s itself', (action) => {
    const { host, runs } = hostIn()

    run([action, 'infra/dns'], host)

    const commands = runs.map(({ command }) => command)
    expect(commands.join('\n')).not.toContain('-auto-approve')
    expect(commands[1]).not.toContain('-input=false')
  })

  it('never moves state when it points at another bucket', () => {
    const { host, runs } = hostIn()

    run(['plan', 'infra/dns'], host)

    expect(runs[0]?.command).not.toContain('-migrate-state')
  })

  it('uses the profile from the workstation config for both commands', () => {
    const { host, runs } = hostIn()

    run(['plan', 'infra/dns'], host)

    expect(runs.map(({ environment }) => environment)).toEqual([
      { AWS_PROFILE: 'acme-dev' },
      { AWS_PROFILE: 'acme-dev' },
    ])
  })

  it('decrypts only the workstation secrets with --secrets', () => {
    const { host, runs, decrypted } = hostIn()

    run(['plan', 'infra/dns', '--secrets'], host)

    expect(decrypted).toEqual(['envs/dev/workstation-secrets.enc.yaml'])
    expect(runs[1]?.environment).toEqual({
      AWS_PROFILE: 'acme-dev',
      TF_VAR_state_passphrase: 'p',
    })
  })

  it('merges in the obfuscated values with --obfuscated', () => {
    const { host, runs } = hostIn()

    run(['plan', 'infra/cost-alerts', '--secrets', '--obfuscated'], host)

    expect(runs[0]?.environment).toEqual({
      AWS_PROFILE: 'acme-dev',
      TF_VAR_state_passphrase: 'p',
      TF_VAR_alert_emails: '["a@b.c"]',
    })
  })

  it('never prints what it decrypted', () => {
    const { host } = hostIn()

    const result = run(['plan', 'infra/dns', '--secrets'], host)

    expect(result.stdout + result.stderr).not.toContain(
      'TF_VAR_state_passphrase',
    )
  })

  it('acts on what DEPLOY_ENV names, in every file', () => {
    const { host, runs, decrypted } = hostIn({ deployEnv: 'staging' })

    const result = run(['plan', 'infra/dns', '--secrets'], host)

    expect(result.stdout).toContain('plan infra/dns in staging')
    expect(decrypted).toEqual(['envs/staging/workstation-secrets.enc.yaml'])
    expect(runs[0]?.command).toContain('bucket=staging-bucket')
    expect(runs[1]?.command).toContain('-var-file=staging.tfvars')
    expect(runs[1]?.environment['AWS_PROFILE']).toBe('acme-staging')
  })

  it('stops if init fails, running nothing else', () => {
    const { host, runs } = hostIn({ exitCodes: [1] })

    expect(run(['apply', 'infra/dns'], host).exitCode).toBe(1)
    expect(runs).toHaveLength(1)
  })

  it('returns what OpenTofu returned', () => {
    const { host } = hostIn({ exitCodes: [0, 3] })

    expect(run(['apply', 'infra/dns'], host).exitCode).toBe(3)
  })

  it('says to select one, running nothing, without an ops section', () => {
    const { host, runs } = hostIn({ noOpsSection: true })

    const result = run(['plan', 'infra/dns'], host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('just env-switch')
    expect(runs).toEqual([])
  })

  it('names a folder that does not exist, running nothing', () => {
    const { host, runs } = hostIn({ deployEnv: 'prod' })

    const result = run(['plan', 'infra/dns'], host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('envs/prod')
    expect(runs).toEqual([])
  })

  it.each([
    ['infra/dns/dev.tfvars', 'infra/dns has no dev.tfvars'],
    ['envs/dev/live-config.yaml', 'envs/dev/live-config.yaml'],
    ['envs/dev/workstation-config.yaml', 'envs/dev/workstation-config.yaml'],
    ['envs/dev/workstation-secrets.enc.yaml', 'See Secrets'],
    ['envs/dev/live-obfuscated.enc.yaml', 'See Secrets'],
  ])('names a missing %s, running nothing', (path, expected) => {
    const { host, runs, decrypted } = hostIn({ missingFiles: [path] })

    const result = run(['plan', 'infra/dns', '--secrets', '--obfuscated'], host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain(expected)
    expect(runs).toEqual([])
    expect(decrypted).toEqual([])
  })

  it('needs no encrypted file that it was not asked for', () => {
    const { host } = hostIn({
      missingFiles: [
        'envs/dev/workstation-secrets.enc.yaml',
        'envs/dev/live-obfuscated.enc.yaml',
      ],
    })

    expect(run(['plan', 'infra/dns'], host).exitCode).toBe(0)
  })

  it('names a file that it cannot decrypt, running nothing', () => {
    const { host, runs } = hostIn({ cannotDecrypt: true })

    const result = run(['plan', 'infra/dns', '--secrets'], host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('envs/dev/workstation-secrets.enc.yaml')
    expect(runs).toEqual([])
  })

  it('names a command that cannot start', () => {
    const { host } = hostIn({ cannotStart: true })

    const result = run(['plan', 'infra/dns'], host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('This command failed: tofu')
  })
})

describe('in CI', () => {
  it.each(['plan', 'apply', 'destroy'])(
    'makes %s fail rather than wait for an answer, with no profile',
    (action) => {
      const { host, runs } = hostIn({
        isContinuousIntegration: true,
        deployEnv: 'dev',
      })

      run([action, 'infra/dns'], host)

      expect(runs[1]?.command).toBe(
        `tofu -chdir=infra/dns ${action} -input=false -var-file=dev.tfvars`,
      )
      expect(runs[1]?.environment).toEqual({})
    },
  )

  it('needs no workstation config', () => {
    const { host } = hostIn({
      isContinuousIntegration: true,
      deployEnv: 'dev',
      missingFiles: ['envs/dev/workstation-config.yaml'],
    })

    expect(run(['plan', 'infra/dns'], host).exitCode).toBe(0)
  })
})

describe('main', () => {
  it.each([
    [[]],
    [['plan']],
    [['show', 'infra/dns']],
    [['plan', 'infra/dns', 'extra']],
    [['plan', 'infra/dns', '--auto-approve']],
    [['plan', 'infra/dns; rm -rf x']],
    [['plan', '/etc']],
    [['plan', '../other']],
  ])('refuses %j, running nothing', (args: string[]) => {
    const { host, runs } = hostIn()

    expect(run(args, host).exitCode).toBe(2)
    expect(runs).toEqual([])
  })

  it('prints its usage with --help', () => {
    const { host } = hostIn()

    expect(run(['--help'], host).stdout).toContain('Usage:')
  })
})
