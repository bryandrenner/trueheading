import { describe, expect, it } from 'vitest'
import { check, main } from './check-configs.ts'
import type { DeployEnvironmentInputs } from './deploy-environment.ts'
import { runRecorded, type ScriptRun } from './support/recording-terminal.ts'

const EXAMPLE_CONFIG = `# Copy this file.
awsProfile: example-profile
`

/** A workstation whose files are those given, by their paths. */
function inputsWith(
  files: Readonly<Record<string, string>>,
  overrides: Partial<DeployEnvironmentInputs> = {},
): DeployEnvironmentInputs {
  const withExample: Readonly<Record<string, string>> = {
    'envs/example/workstation-config.yaml': EXAMPLE_CONFIG,
    ...files,
  }
  return {
    deployEnv: undefined,
    isContinuousIntegration: false,
    knownEnvironments: ['dev', 'staging'],
    read: (path) => withExample[path],
    ...overrides,
  }
}

function problems(inputs: DeployEnvironmentInputs): string[] {
  return [...check(inputs)]
    .filter((finding) => finding.isProblem)
    .map((finding) => finding.message)
}

/** Runs main, and captures what it printed. */
function run(inputs: DeployEnvironmentInputs, ...args: string[]): ScriptRun {
  return runRecorded((terminal) => main(args, () => inputs, terminal))
}

describe('.env', () => {
  it('is fine when it selects a deploy environment that envs/ defines', () => {
    expect(problems(inputsWith({ '.env': 'DEPLOY_ENV=dev\n' }))).toEqual([])
  })

  it.each([
    ['it’s missing', {}],
    ['it selects none', { '.env': 'DEPLOY_ENV=\n' }],
  ])('is fine when %s, since only deploying needs one', (_case, files) => {
    expect([...check(inputsWith(files))]).toEqual([
      {
        message:
          'No deploy environment is selected, which only deploying needs',
        isProblem: false,
      },
    ])
  })

  it('names the environments that exist, if it selects another', () => {
    expect(problems(inputsWith({ '.env': 'DEPLOY_ENV=prod\n' }))).toEqual([
      "There's no envs/prod folder. These exist: dev, staging.",
    ])
  })

  it('isn’t needed when DEPLOY_ENV selects one', () => {
    expect(problems(inputsWith({}, { deployEnv: 'staging' }))).toEqual([])
  })
})

describe('the deploy environment’s workstation-config.yaml', () => {
  it('isn’t needed by those who don’t deploy', () => {
    const findings = [...check(inputsWith({ '.env': 'DEPLOY_ENV=dev\n' }))]

    expect(findings).toContainEqual({
      message:
        "There's no envs/dev/workstation-config.yaml, which only those who deploy to dev need",
      isProblem: false,
    })
  })

  it('is fine with your own values', () => {
    const inputs = inputsWith({
      '.env': 'DEPLOY_ENV=dev\n',
      'envs/dev/workstation-config.yaml': 'awsProfile: acme-dev\n',
    })

    expect(problems(inputs)).toEqual([])
  })

  it('names a value that’s still the example’s', () => {
    const inputs = inputsWith({
      '.env': 'DEPLOY_ENV=dev\n',
      'envs/dev/workstation-config.yaml': EXAMPLE_CONFIG,
    })

    expect(problems(inputs)).toEqual([
      "envs/dev/workstation-config.yaml still has the example's awsProfile. Change it to your own.",
    ])
  })

  it('names what’s wrong with an invalid one', () => {
    const inputs = inputsWith({
      '.env': 'DEPLOY_ENV=dev\n',
      'envs/dev/workstation-config.yaml': 'awsProfle: acme-dev\n',
    })

    expect(problems(inputs)).toEqual([
      expect.stringContaining('envs/dev/workstation-config.yaml:') as string,
    ])
  })
})

describe('in CI', () => {
  it('needs no deploy environment', () => {
    expect(problems(inputsWith({}, { isContinuousIntegration: true }))).toEqual(
      [],
    )
  })

  it('checks the one that DEPLOY_ENV selects', () => {
    const inputs = inputsWith(
      {},
      { isContinuousIntegration: true, deployEnv: 'prod' },
    )

    expect(problems(inputs)).toEqual([
      "There's no envs/prod folder. These exist: dev, staging.",
    ])
  })

  it('ignores .env, and needs no workstation-config.yaml', () => {
    const inputs = inputsWith(
      {
        '.env': 'DEPLOY_ENV=prod\n',
        'envs/dev/workstation-config.yaml': EXAMPLE_CONFIG,
      },
      { isContinuousIntegration: true, deployEnv: 'dev' },
    )

    expect(problems(inputs)).toEqual([])
  })
})

describe('main', () => {
  it('names the fix, and exits nonzero, when one isn’t', () => {
    const result = run(inputsWith({ '.env': 'DEPLOY_ENV=prod\n' }), '--quiet')

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('These exist: dev, staging.')
  })
})
