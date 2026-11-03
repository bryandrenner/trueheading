/**
 * Reports whether this contributor can act on the target environment, changing
 * nothing. Each problem names its fix. Exits nonzero if it finds a problem.
 *
 * Tools that only deploying needs are checked here, rather than in
 * machine-check.ts, so that a contributor who never deploys doesn't need them.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 *
 * Usage, from anywhere in the repository:
 *
 *     nx ops-check commands
 */

import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { fine, type Finding, problem, runCheck } from './check-runner.ts'
import { readLocalConfig } from './local-config.ts'
import { resolveTargetEnvironment } from './target-environment.ts'
import {
  CommandFailedError,
  HostWorkstation,
  hostTerminal,
  type Terminal,
  type Workstation,
} from './workstation.ts'

const USAGE = `Usage: ops-check [--quiet]

Reports whether you can act on the target environment, without changing anything.

  --quiet  print only what's wrong, if anything`

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

const LOCAL_TOOLS = ['aws', 'sops'] as const

const CI_TOOLS = ['aws', 'jq'] as const

const SEE_TOOLS = 'See One-time workstation setup, in CONTRIBUTING.md.'

/** The secrets file that OpenTofu reads an environment's secrets from. */
export function secretsFilePath(environment: string): string {
  return `secrets/${environment}.enc.yaml`
}

/** What this check reads besides the workstation, which tests can replace. */
export interface OpsInputs {
  readonly localConfig: ReturnType<typeof readLocalConfig>
  readonly deployEnv: string | undefined
  hasFile(path: string): boolean
}

/** Checks access to the target environment, and returns the exit code. */
export function main(
  args: readonly string[],
  workstation: Workstation = new HostWorkstation(),
  loadInputs: () => OpsInputs = hostInputs,
  terminal: Terminal = hostTerminal,
): number {
  return runCheck(
    { usage: USAGE, findings: () => check(workstation, loadInputs()) },
    args,
    terminal,
  )
}

/** Yields what it finds about each thing that deploying needs. */
export function* check(
  workstation: Workstation,
  inputs: OpsInputs,
): Generator<Finding> {
  const isContinuousIntegration = workstation.isContinuousIntegration()
  const target = resolveTargetEnvironment({
    localConfig: inputs.localConfig,
    deployEnv: inputs.deployEnv,
    isContinuousIntegration,
  })
  if (target.status === 'unavailable') {
    yield problem(target.problem)
    return
  }
  yield fine(`The target environment is ${target.name}`)

  if (isContinuousIntegration) {
    yield* checkTools(workstation, CI_TOOLS)
    if (workstation.hasCommand('aws')) {
      yield checkRole(workstation, target.name)
    }
    return
  }

  yield* checkTools(workstation, LOCAL_TOOLS)
  yield checkSecretsFile(inputs, target.name)
  if (workstation.hasCommand('aws') && target.awsProfile !== undefined) {
    yield checkSignedIn(workstation, target.awsProfile)
  }
}

function* checkTools(
  workstation: Pick<Workstation, 'hasCommand'>,
  tools: readonly string[],
): Generator<Finding> {
  for (const command of tools) {
    yield workstation.hasCommand(command)
      ? fine(`${command} is available`)
      : problem(`${command} is unavailable. ${SEE_TOOLS}`)
  }
}

function checkSecretsFile(inputs: OpsInputs, environment: string): Finding {
  const path = secretsFilePath(environment)
  return inputs.hasFile(path)
    ? fine(`${path} exists`)
    : problem(`${path} doesn't exist. See Secrets, in CONTRIBUTING.md.`)
}

function checkSignedIn(
  workstation: Pick<Workstation, 'succeeds'>,
  awsProfile: string,
): Finding {
  return workstation.succeeds(
    'aws',
    'sts',
    'get-caller-identity',
    '--profile',
    awsProfile,
  )
    ? fine(`The AWS profile ${awsProfile} is signed in`)
    : problem(
        `The AWS profile ${awsProfile} isn't signed in. Sign in with: just session-up`,
      )
}

// A session on the wrong role could otherwise act on the wrong environment, or
// fail partway through, once it reaches something that the role can't do.
function checkRole(
  workstation: Pick<Workstation, 'output'>,
  environment: string,
): Finding {
  const role = `b2c-starter-${environment}-deploy`
  let arn: string
  try {
    arn = workstation.output(
      'aws',
      'sts',
      'get-caller-identity',
      '--query',
      'Arn',
      '--output',
      'text',
    )
  } catch (error) {
    if (error instanceof CommandFailedError) {
      return problem(`CI isn't signed in to AWS, as ${role}.`)
    }
    throw error
  }
  return arn.includes(`:assumed-role/${role}/`)
    ? fine(`CI is signed in as ${role}`)
    : problem(`CI is signed in as ${arn.trim()}, rather than ${role}.`)
}

function hostInputs(): OpsInputs {
  return {
    localConfig: readLocalConfig(),
    deployEnv: process.env['DEPLOY_ENV'],
    hasFile: (path) => existsSync(`${REPOSITORY_ROOT}${path}`),
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
