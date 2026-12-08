import { describe, expect, it } from 'vitest'
import { check, type CheckSecretsInputs, main } from './check-secrets.ts'
import type { Terminal } from './workstation.ts'

const SECRETS = 'envs/dev/workstation-secrets.enc.yaml'
const LIVE_OBFUSCATED = 'envs/dev/live-obfuscated.enc.yaml'

const EXAMPLE_SECRETS = `# Copy this file.
TF_VAR_state_passphrase: not-a-real-passphrase
`

interface State {
  /** Each file's contents, by its path, over a ready deployer's. */
  files?: Readonly<Record<string, string>>
  missing?: readonly string[]
  /** What each file decrypts to, by its path, over a ready deployer's. */
  decrypted?: Readonly<Record<string, Readonly<Record<string, string>>>>
  undecryptable?: readonly string[]
}

// A deployer of dev, whose secrets are ready.
function inputsIn(
  state: State = {},
  overrides: Partial<CheckSecretsInputs> = {},
): CheckSecretsInputs & { decrypting: string[] } {
  const files: Readonly<Record<string, string>> = {
    '.env': 'DEPLOY_ENV=dev\n',
    'envs/dev/workstation-config.yaml': 'awsProfile: acme-dev\n',
    'envs/example/workstation-secrets.enc.yaml': EXAMPLE_SECRETS,
    [SECRETS]: 'sops: encrypted',
    [LIVE_OBFUSCATED]: 'sops: encrypted',
    ...state.files,
  }
  const decrypted: Readonly<Record<string, Readonly<Record<string, string>>>> =
    {
      [SECRETS]: { TF_VAR_state_passphrase: 'a-real-one' },
      [LIVE_OBFUSCATED]: { TF_VAR_alert_emails: '[]' },
      ...state.decrypted,
    }
  const decrypting: string[] = []
  return {
    deployEnv: undefined,
    isContinuousIntegration: false,
    knownEnvironments: ['dev'],
    read: (path) =>
      (state.missing ?? []).includes(path) ? undefined : files[path],
    sops: {
      decrypt: (path) => {
        decrypting.push(path)
        return (state.undecryptable ?? []).includes(path)
          ? undefined
          : decrypted[path]
      },
    },
    decrypting,
    ...overrides,
  }
}

function problems(inputs: CheckSecretsInputs): string[] {
  return [...check(inputs)]
    .filter((finding) => finding.isProblem)
    .map((finding) => finding.message)
}

/** Runs main, and captures what it printed. */
function run(
  inputs: CheckSecretsInputs,
  ...args: string[]
): { exitCode: number; stdout: string; stderr: string } {
  const out: string[] = []
  const err: string[] = []
  const terminal: Terminal = {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  }
  const exitCode = main(args, () => inputs, terminal)
  return { exitCode, stdout: out.join('\n'), stderr: err.join('\n') }
}

describe('a deployer’s secrets', () => {
  it('are fine when they decrypt, with their own values', () => {
    expect(problems(inputsIn())).toEqual([])
  })

  it('name what creates the file, if it’s missing', () => {
    const inputs = inputsIn({ missing: [SECRETS] })

    expect(problems(inputs)).toEqual([
      `${SECRETS} doesn't exist. Create it with: mise prep-secrets`,
    ])
  })

  it('name a file that doesn’t decrypt', () => {
    const inputs = inputsIn({ undecryptable: [SECRETS] })

    expect(problems(inputs)).toEqual([
      `${SECRETS} can't be decrypted with your keys, or isn't encrypted. See Secrets, in docs/engineering/how-tos/deploying.md.`,
    ])
  })

  it('name a value that’s still the example’s, and how to change it', () => {
    const inputs = inputsIn({
      decrypted: {
        [SECRETS]: { TF_VAR_state_passphrase: 'not-a-real-passphrase' },
      },
    })

    expect(problems(inputs)).toEqual([
      `${SECRETS} still has the example's TF_VAR_state_passphrase. Change it to your own with: sops edit ${SECRETS}`,
    ])
  })

  it('name each key that the example has, and the file lacks', () => {
    const inputs = inputsIn({
      files: {
        'envs/example/workstation-secrets.enc.yaml': `${EXAMPLE_SECRETS}TF_VAR_other: x\nTF_VAR_more: y\n`,
      },
    })

    expect(problems(inputs)).toEqual([
      `${SECRETS} lacks TF_VAR_other and TF_VAR_more. Add them with: sops edit ${SECRETS}`,
    ])
  })

  it('never print a secret', () => {
    const inputs = inputsIn({
      decrypted: {
        [SECRETS]: { TF_VAR_state_passphrase: 'not-a-real-passphrase' },
      },
    })

    const result = run(inputs)

    expect(`${result.stdout}${result.stderr}`).not.toContain('not-a-real')
    expect(`${result.stdout}${result.stderr}`).not.toContain('a-real-one')
  })

  it('include the environment’s live-obfuscated file, which another operator shares', () => {
    const inputs = inputsIn({ undecryptable: [LIVE_OBFUSCATED] })

    expect(problems(inputs)).toEqual([
      `${LIVE_OBFUSCATED} can't be decrypted with your keys. Have an operator who deploys add your public key, as Secrets, in docs/engineering/how-tos/deploying.md, describes.`,
    ])
  })

  it('are the selected deploy environment’s', () => {
    const inputs = inputsIn(
      {
        files: {
          'envs/staging/workstation-config.yaml': 'awsProfile: acme-staging\n',
        },
      },
      { deployEnv: 'staging', knownEnvironments: ['dev', 'staging'] },
    )

    expect(problems(inputs)).toContain(
      "envs/staging/workstation-secrets.enc.yaml doesn't exist. Create it with: mise prep-secrets",
    )
  })
})

describe('what needs no secrets', () => {
  it('is a contributor who doesn’t deploy to the environment, whose files aren’t read', () => {
    const inputs = inputsIn({
      missing: ['envs/dev/workstation-config.yaml'],
    })

    expect([...check(inputs)]).toEqual([
      {
        message: "You don't deploy to dev, so you need no secrets for it",
        isProblem: false,
      },
    ])
    expect(inputs.decrypting).toEqual([])
  })

  it('is CI, which provides its own', () => {
    const inputs = inputsIn(
      { missing: ['.env'] },
      { isContinuousIntegration: true },
    )

    expect(problems(inputs)).toEqual([])
    expect(inputs.decrypting).toEqual([])
  })
})

describe('main', () => {
  it('names how to select a deploy environment, if none is', () => {
    const result = run(inputsIn({ missing: ['.env'] }), '--quiet')

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('mise prep-configs')
  })

  it('prints nothing with --quiet when the secrets are ready', () => {
    expect(run(inputsIn(), '--quiet')).toEqual({
      exitCode: 0,
      stdout: '',
      stderr: '',
    })
  })

  it('prints its usage with --help', () => {
    expect(run(inputsIn(), '--help').stdout).toContain('Usage:')
  })
})
