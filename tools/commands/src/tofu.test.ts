import { describe, expect, it } from 'vitest'
import { main, type TofuHost, type TofuOptions } from './tofu.ts'
import type { Terminal } from './workstation.ts'
import { CommandFailedError } from './workstation.ts'

interface HostState {
  isContinuousIntegration?: boolean
  deployEnv?: string
  missingFiles?: readonly string[]
  exitCodes?: readonly number[]
  cannotStart?: boolean
  cannotDecrypt?: boolean
  /** What the contributor types when asked, or null if the input ends. */
  answer?: string | null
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

function liveConfig(environment: string): string {
  return [
    `stateBucket: ${environment}-bucket`,
    "awsAccountId: '012345678901'",
    'region: us-east-1',
    `baseDomain: ${environment}.example.com`,
    '',
  ].join('\n')
}

const DEV_SETTINGS = {
  TF_VAR_environment: 'dev',
  TF_VAR_state_bucket: 'dev-bucket',
  TF_VAR_aws_account_id: '012345678901',
  TF_VAR_region: 'us-east-1',
  TF_VAR_base_domain: 'dev.example.com',
}

function hostIn(state: HostState = {}): {
  host: TofuHost
  runs: Run[]
  decrypted: string[]
  questions: string[]
} {
  const runs: Run[] = []
  const decrypted: string[] = []
  const questions: string[] = []
  const exitCodes = [...(state.exitCodes ?? [])]
  const host: TofuHost = {
    deployEnv: state.deployEnv,
    isContinuousIntegration: state.isContinuousIntegration ?? false,
    knownEnvironments: ['dev', 'staging'],
    read: (path) => {
      if ((state.missingFiles ?? []).includes(path)) {
        return undefined
      }
      if (path === '.env') {
        return 'DEPLOY_ENV=dev\n'
      }
      if (path.endsWith('/workstation-config.yaml')) {
        return path.includes('/dev/')
          ? 'awsProfile: acme-dev\n'
          : 'awsProfile: acme-staging\n'
      }
      if (path.endsWith('/live-config.yaml')) {
        return liveConfig(path.includes('/dev/') ? 'dev' : 'staging')
      }
      return 'exists'
    },
    ask: (question) => {
      questions.push(question)
      const answer = state.answer === undefined ? 'dev' : state.answer
      return answer ?? undefined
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
  return { host, runs, decrypted, questions }
}

function run(
  args: readonly string[],
  host: TofuHost,
  options: TofuOptions = {},
): { exitCode: number; stdout: string; stderr: string } {
  const out: string[] = []
  const err: string[] = []
  const terminal: Terminal = {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  }
  const exitCode = main(args, () => host, terminal, options)
  return { exitCode, stdout: out.join('\n'), stderr: err.join('\n') }
}

const INIT =
  'tofu -chdir=infra/dns init -var-file=dev.tfvars -input=false -reconfigure'

describe('an action, on a workstation', () => {
  it.each(['plan', 'apply', 'destroy'])(
    'initializes, then runs %s',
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

  it.each([
    ['apply', 'applies'],
    ['destroy', 'destroys'],
  ])(
    'has the contributor confirm the deploy environment before %s',
    (action, change) => {
      const { host, questions } = hostIn()

      run([action, 'infra/dns'], host)

      expect(questions).toEqual([
        `This ${change} infra/dns in the dev deploy environment. Type dev to continue: `,
      ])
    },
  )

  it.each([['yes'], ['staging'], [''], [null]])(
    'changes nothing when the answer is %j, rather than the name',
    (answer) => {
      const { host, runs } = hostIn({ answer })

      const result = run(['apply', 'infra/dns'], host)

      expect(result.exitCode).toBe(1)
      expect(result.stderr).toContain('nothing changed in dev')
      expect(runs).toEqual([])
    },
  )

  it('accepts the name with space around it', () => {
    const { host, runs } = hostIn({ answer: ' dev ' })

    expect(run(['apply', 'infra/dns'], host).exitCode).toBe(0)
    expect(runs).toHaveLength(2)
  })

  it('asks nothing before a plan, which changes nothing', () => {
    const { host, questions } = hostIn()

    run(['plan', 'infra/dns'], host)

    expect(questions).toEqual([])
  })

  it('asks nothing when its caller has had the deploy environment confirmed', () => {
    const { host, runs, questions } = hostIn()

    run(['destroy', 'infra/dns'], host, { isDeployEnvironmentConfirmed: true })

    expect(questions).toEqual([])
    expect(runs).toHaveLength(2)
  })

  it('asks only once it has everything it needs', () => {
    const { host, questions } = hostIn({
      missingFiles: ['envs/dev/workstation-secrets.enc.yaml'],
    })

    expect(run(['apply', 'infra/dns'], host).exitCode).toBe(1)
    expect(questions).toEqual([])
  })

  it('never moves state when it points at another bucket', () => {
    const { host, runs } = hostIn()

    run(['plan', 'infra/dns'], host)

    expect(runs[0]?.command).not.toContain('-migrate-state')
  })

  it('passes no variables file when the configuration has none', () => {
    const { host, runs } = hostIn({ missingFiles: ['infra/dns/dev.tfvars'] })

    expect(run(['plan', 'infra/dns'], host).exitCode).toBe(0)

    expect(runs[1]?.command).toBe('tofu -chdir=infra/dns plan')
  })

  it('passes the live config, the profile, and the secrets to both', () => {
    const { host, runs } = hostIn()

    run(['plan', 'infra/dns'], host)

    const expected = {
      ...DEV_SETTINGS,
      AWS_PROFILE: 'acme-dev',
      TF_VAR_state_passphrase: 'p',
    }
    expect(runs.map(({ environment }) => environment)).toEqual([
      expected,
      expected,
    ])
  })

  it('gives most configurations only the workstation secrets', () => {
    const { host, decrypted } = hostIn()

    run(['plan', 'infra/dns'], host)

    expect(decrypted).toEqual(['envs/dev/workstation-secrets.enc.yaml'])
  })

  it('gives the cost alerts the obfuscated values too', () => {
    const { host, runs } = hostIn()

    run(['plan', 'infra/cost-alerts'], host)

    expect(runs[0]?.environment).toMatchObject({
      TF_VAR_state_passphrase: 'p',
      TF_VAR_alert_emails: '["a@b.c"]',
    })
  })

  it('never prints what it decrypted', () => {
    const { host } = hostIn()

    const result = run(['plan', 'infra/dns'], host)

    expect(result.stdout + result.stderr).not.toContain(
      'TF_VAR_state_passphrase',
    )
  })

  it('acts on what the variable names, in every file', () => {
    const { host, runs, decrypted } = hostIn({ deployEnv: 'staging' })

    const result = run(['plan', 'infra/dns'], host)

    expect(result.stdout).toContain('plan infra/dns in staging')
    expect(decrypted).toEqual(['envs/staging/workstation-secrets.enc.yaml'])
    expect(runs[1]?.command).toContain('-var-file=staging.tfvars')
    expect(runs[1]?.environment).toMatchObject({
      AWS_PROFILE: 'acme-staging',
      TF_VAR_environment: 'staging',
      TF_VAR_state_bucket: 'staging-bucket',
      TF_VAR_base_domain: 'staging.example.com',
    })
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

  it('fails naming the fix, running nothing, without a selection', () => {
    const { host, runs } = hostIn({ missingFiles: ['.env'] })

    const result = run(['plan', 'infra/dns'], host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('mise select-deploy-env <name>')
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
    ['infra/cost-alerts/versions.tf', "isn't an OpenTofu configuration"],
    ['envs/dev/live-config.yaml', 'envs/dev/live-config.yaml'],
    ['envs/dev/workstation-config.yaml', 'envs/dev/workstation-config.yaml'],
    ['envs/dev/workstation-secrets.enc.yaml', 'See Secrets'],
    ['envs/dev/live-obfuscated.enc.yaml', 'See Secrets'],
  ])('names a missing %s, running nothing', (path, expected) => {
    const { host, runs, decrypted } = hostIn({ missingFiles: [path] })

    const result = run(['plan', 'infra/cost-alerts'], host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain(expected)
    expect(runs).toEqual([])
    expect(decrypted).toEqual([])
  })

  it('needs no obfuscated file for a configuration that does not use it', () => {
    const { host } = hostIn({
      missingFiles: ['envs/dev/live-obfuscated.enc.yaml'],
    })

    expect(run(['plan', 'infra/dns'], host).exitCode).toBe(0)
  })

  it('names a file that it cannot decrypt, running nothing', () => {
    const { host, runs } = hostIn({ cannotDecrypt: true })

    const result = run(['plan', 'infra/dns'], host)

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

describe('a pass-through', () => {
  it('runs only what it is told, without initializing', () => {
    const { host, runs } = hostIn()

    run(['run', 'infra/dns', 'output', '-raw', 'name_servers'], host)

    expect(runs.map(({ command }) => command)).toEqual([
      'tofu -chdir=infra/dns output -var-file=dev.tfvars -raw name_servers',
    ])
  })

  it('leaves out the variables file where OpenTofu would refuse it', () => {
    const { host, runs } = hostIn()

    run(['run', 'infra/dns', 'state', 'list'], host)

    expect(runs[0]?.command).toBe('tofu -chdir=infra/dns state list')
  })

  it('passes the same settings and secrets as an action', () => {
    const { host, runs } = hostIn()

    run(['run', 'infra/dns', 'state', 'list'], host)

    expect(runs[0]?.environment).toEqual({
      ...DEV_SETTINGS,
      AWS_PROFILE: 'acme-dev',
      TF_VAR_state_passphrase: 'p',
    })
  })

  it('keeps an argument whole, whatever it holds', () => {
    const { host, runs } = hostIn()
    const replace = '-replace=a.b["you@example.com"]'

    run(['run', 'infra/dns', 'apply', replace], host)

    expect(runs[0]?.command.endsWith(replace)).toBe(true)
  })

  it('keeps its own output free of anything but what OpenTofu prints', () => {
    const { host } = hostIn()

    const result = run(['run', 'infra/dns', 'output'], host)

    expect(result.stdout).toBe('')
    expect(result.stderr).toBe('==> infra/dns in dev')
  })

  it('returns what OpenTofu returned', () => {
    const { host } = hostIn({ exitCodes: [2] })

    expect(run(['run', 'infra/dns', 'plan'], host).exitCode).toBe(2)
  })

  it('fails without a selection, running nothing', () => {
    const { host, runs } = hostIn({ missingFiles: ['.env'] })

    expect(run(['run', 'infra/dns', 'plan'], host).exitCode).toBe(1)
    expect(runs).toEqual([])
  })
})

describe('in CI', () => {
  it.each([
    ['plan', '-input=false'],
    ['apply', '-auto-approve -input=false'],
    ['destroy', '-auto-approve -input=false'],
  ])(
    'runs %s without asking anything, with only the live config',
    (action, flags) => {
      const { host, runs, decrypted, questions } = hostIn({
        isContinuousIntegration: true,
        deployEnv: 'dev',
      })

      run([action, 'infra/dns'], host)

      expect(runs[1]?.command).toBe(
        `tofu -chdir=infra/dns ${action} -var-file=dev.tfvars ${flags}`,
      )
      expect(runs[1]?.environment).toEqual(DEV_SETTINGS)
      expect(decrypted).toEqual([])
      expect(questions).toEqual([])
    },
  )

  it('needs none of the files that git ignores', () => {
    const { host } = hostIn({
      isContinuousIntegration: true,
      deployEnv: 'dev',
      missingFiles: [
        '.env',
        'envs/dev/workstation-config.yaml',
        'envs/dev/workstation-secrets.enc.yaml',
      ],
    })

    expect(run(['plan', 'infra/dns'], host).exitCode).toBe(0)
  })
})

describe('main', () => {
  it.each([
    [[]],
    [['plan']],
    [['run', 'infra/dns']],
    [['show', 'infra/dns']],
    [['plan', 'infra/dns', 'extra']],
    [['plan', 'infra/dns; rm -rf x']],
    [['plan', '/etc']],
    [['plan', '../other']],
    [['run', '../other', 'plan']],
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
