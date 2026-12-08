/**
 * Reports whether your secrets for the deploy environment are ready, if you deploy
 * to it, changing nothing: that your workstation-secrets.enc.yaml exists,
 * decrypts, and has every key that the example's has, each with your own value,
 * and that the environment's live-obfuscated.enc.yaml decrypts with your keys too.
 * It never prints a secret. Each problem names its fix. Exits nonzero if it finds
 * a problem.
 *
 * Having a workstation-config.yaml for the environment is what marks a
 * contributor as someone who deploys to it, so without one, there's nothing to
 * check. Nor is there in CI, which provides its own secrets, as environment
 * variables, which the commands that need them check.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 *
 * Usage, from anywhere in the repository:
 *
 *     mise check-secrets
 */

import { fine, type Finding, problem, runCheck } from './check-runner.ts'
import {
  type DeployEnvironmentInputs,
  resolveDeployEnvironment,
} from './deploy-environment.ts'
import {
  knownEnvironments,
  liveObfuscatedPath,
  parseFlatYaml,
  readRepositoryFile,
  TEMPLATE_ENVIRONMENT,
  workstationConfigPath,
  workstationSecretsPath,
} from './environment-files.ts'
import { hostSops, type Sops } from './sops.ts'
import {
  hostTerminal,
  isContinuousIntegration,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: check-secrets [--quiet]

Reports whether your secrets for the deploy environment are ready, if you deploy
to it, without changing anything.

  --quiet  print only what's wrong, if anything`

const SEE_SECRETS = 'See Secrets, in docs/engineering/how-tos/deploying.md.'

/** What this reads, which tests can replace. */
export interface CheckSecretsInputs extends DeployEnvironmentInputs {
  readonly sops: Pick<Sops, 'decrypt'>
}

/** Checks the secrets, and returns the process's exit code. */
export function main(
  args: readonly string[],
  loadInputs: () => CheckSecretsInputs = hostInputs,
  terminal: Terminal = hostTerminal,
): number {
  return runCheck(
    { usage: USAGE, findings: () => check(loadInputs()) },
    args,
    terminal,
  )
}

/** Yields what it finds about each secrets file. */
export function* check(inputs: CheckSecretsInputs): Generator<Finding> {
  if (inputs.isContinuousIntegration) {
    yield fine('CI provides its own secrets')
    return
  }
  const environment = resolveDeployEnvironment(inputs)
  if (environment.status === 'unavailable') {
    yield problem(environment.problem)
    return
  }

  const { name } = environment
  if (inputs.read(workstationConfigPath(name)) === undefined) {
    yield fine(`You don't deploy to ${name}, so you need no secrets for it`)
    return
  }
  yield* checkWorkstationSecrets(name, inputs)
  yield checkLiveObfuscated(name, inputs)
}

function* checkWorkstationSecrets(
  environment: string,
  inputs: CheckSecretsInputs,
): Generator<Finding> {
  const path = workstationSecretsPath(environment)
  if (inputs.read(path) === undefined) {
    yield problem(`${path} doesn't exist. Create it with: mise prep-secrets`)
    return
  }
  const secrets = inputs.sops.decrypt(path)
  if (secrets === undefined) {
    yield problem(
      `${path} can't be decrypted with your keys, or isn't encrypted. ${SEE_SECRETS}`,
    )
    return
  }

  const examples = exampleSecrets(inputs)
  const keys = Object.keys(examples)
  const missing = keys.filter((key) => secrets[key] === undefined)
  const unchanged = keys.filter((key) => secrets[key] === examples[key])
  const edit = `sops edit ${path}`
  if (missing.length > 0) {
    yield problem(
      `${path} lacks ${missing.join(' and ')}. Add ${them(missing)} with: ${edit}`,
    )
  }
  if (unchanged.length > 0) {
    yield problem(
      `${path} still has the example's ${unchanged.join(' and ')}. Change ${them(unchanged)} to your own with: ${edit}`,
    )
  }
  if (missing.length === 0 && unchanged.length === 0) {
    yield fine(`${path} has your own values`)
  }
}

function them(keys: readonly string[]): string {
  return keys.length === 1 ? 'it' : 'them'
}

// The example isn't encrypted, since it holds only made-up values. If it can't
// be read, there are no placeholders to look for.
function exampleSecrets(
  inputs: CheckSecretsInputs,
): Readonly<Record<string, string>> {
  const text = inputs.read(workstationSecretsPath(TEMPLATE_ENVIRONMENT))
  try {
    return text === undefined ? {} : parseFlatYaml(text)
  } catch {
    return {}
  }
}

// Every operator needs to decrypt it, and another operator adds their key.
function checkLiveObfuscated(
  environment: string,
  inputs: CheckSecretsInputs,
): Finding {
  const path = liveObfuscatedPath(environment)
  if (inputs.read(path) === undefined) {
    return problem(`${path} doesn't exist. ${SEE_SECRETS}`)
  }
  return inputs.sops.decrypt(path) === undefined
    ? problem(
        `${path} can't be decrypted with your keys. Have an operator who deploys add your public key, as Secrets, in docs/engineering/how-tos/deploying.md, describes.`,
      )
    : fine(`${path} decrypts`)
}

function hostInputs(): CheckSecretsInputs {
  return {
    deployEnv: process.env['DEPLOY_ENV'],
    isContinuousIntegration: isContinuousIntegration(),
    knownEnvironments: knownEnvironments(),
    read: readRepositoryFile,
    sops: hostSops,
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
