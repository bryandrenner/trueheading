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
}

function hostIn(state: HostState = {}): {
  host: TofuHost
  commands: string[]
  profiles: (string | undefined)[]
} {
  const commands: string[] = []
  const profiles: (string | undefined)[] = []
  const exitCodes = [...(state.exitCodes ?? [])]
  const host: TofuHost = {
    localConfig: state.isContinuousIntegration
      ? { status: 'missing' }
      : {
          status: 'valid',
          settings: state.noOpsSection
            ? {}
            : { ops: { awsProfile: 'acme-dev', environment: 'dev' } },
        },
    deployEnv: state.deployEnv,
    isContinuousIntegration: state.isContinuousIntegration ?? false,
    hasFile: (path) => !(state.missingFiles ?? []).includes(path),
    run: (command, awsProfile) => {
      if (state.cannotStart) {
        throw new CommandFailedError(command)
      }
      commands.push(command.join(' | '))
      profiles.push(awsProfile)
      return exitCodes.shift() ?? 0
    },
  }
  return { host, commands, profiles }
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

describe('on a workstation', () => {
  it.each(['plan', 'apply', 'destroy'])(
    'initializes, then runs %s, with the variables each time',
    (action) => {
      const { host, commands } = hostIn()

      expect(run([action, 'infra/dns'], host).exitCode).toBe(0)

      expect(commands).toEqual([
        'tofu | -chdir=infra/dns | init | -input=false | -var-file=dev.tfvars',
        `tofu | -chdir=infra/dns | ${action} | -var-file=dev.tfvars`,
      ])
    },
  )

  it.each(['apply', 'destroy'])('never approves %s itself', (action) => {
    const { host, commands } = hostIn()

    run([action, 'infra/dns'], host)

    expect(commands.join('\n')).not.toContain('-auto-approve')
    expect(commands[1]).not.toContain('-input=false')
  })

  it('uses the profile from the ops section for both commands', () => {
    const { host, profiles } = hostIn()

    run(['plan', 'infra/dns'], host)

    expect(profiles).toEqual(['acme-dev', 'acme-dev'])
  })

  it('wraps each command in SOPS with --secrets', () => {
    const { host, commands } = hostIn()

    run(['apply', 'infra/cost-alerts', '--secrets'], host)

    expect(commands).toEqual([
      'sops | exec-env | secrets/dev.enc.yaml | tofu -chdir=infra/cost-alerts init -input=false -var-file=dev.tfvars',
      'sops | exec-env | secrets/dev.enc.yaml | tofu -chdir=infra/cost-alerts apply -var-file=dev.tfvars',
    ])
  })

  it('acts on what DEPLOY_ENV names', () => {
    const { host, commands } = hostIn({ deployEnv: 'staging' })

    const result = run(['plan', 'infra/dns', '--secrets'], host)

    expect(result.stdout).toContain('plan infra/dns in staging')
    expect(commands[1]).toContain('secrets/staging.enc.yaml')
    expect(commands[1]).toContain('-var-file=staging.tfvars')
  })

  it('stops if init fails, running nothing else', () => {
    const { host, commands } = hostIn({ exitCodes: [1] })

    expect(run(['apply', 'infra/dns'], host).exitCode).toBe(1)
    expect(commands).toHaveLength(1)
  })

  it('returns what OpenTofu returned', () => {
    const { host } = hostIn({ exitCodes: [0, 3] })

    expect(run(['apply', 'infra/dns'], host).exitCode).toBe(3)
  })

  it('names the section to add, running nothing, without one', () => {
    const { host, commands } = hostIn({ noOpsSection: true })

    const result = run(['plan', 'infra/dns'], host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('"ops":')
    expect(commands).toEqual([])
  })

  it('names a configuration without that environment, running nothing', () => {
    const { host, commands } = hostIn({
      missingFiles: ['infra/dns/dev.tfvars'],
    })

    const result = run(['plan', 'infra/dns'], host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('infra/dns has no dev.tfvars')
    expect(commands).toEqual([])
  })

  it('names a missing secrets file, running nothing', () => {
    const { host, commands } = hostIn({
      missingFiles: ['secrets/dev.enc.yaml'],
    })

    const result = run(['plan', 'infra/dns', '--secrets'], host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('secrets/dev.enc.yaml')
    expect(commands).toEqual([])
  })

  it('needs no secrets file without --secrets', () => {
    const { host } = hostIn({ missingFiles: ['secrets/dev.enc.yaml'] })

    expect(run(['plan', 'infra/dns'], host).exitCode).toBe(0)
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
      const { host, commands, profiles } = hostIn({
        isContinuousIntegration: true,
        deployEnv: 'dev',
      })

      run([action, 'infra/dns'], host)

      expect(commands[1]).toBe(
        `tofu | -chdir=infra/dns | ${action} | -input=false | -var-file=dev.tfvars`,
      )
      expect(profiles).toEqual([undefined, undefined])
    },
  )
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
    const { host, commands } = hostIn()

    expect(run(args, host).exitCode).toBe(2)
    expect(commands).toEqual([])
  })

  it('prints its usage with --help', () => {
    const { host } = hostIn()

    expect(run(['--help'], host).stdout).toContain('Usage:')
  })
})
