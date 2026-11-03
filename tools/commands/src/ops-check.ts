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

import { fine, type Finding, problem, runCheck } from './check-runner.ts'
import {
  knownEnvironments,
  loadLiveConfig,
  loadWorkstationConfig,
  type ReadFile,
  readRepositoryFile,
  workstationSecretsPath,
} from './environment-files.ts'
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

const LOCAL_TOOLS = ['aws', 'sops'] as const

const CI_TOOLS = ['aws', 'jq'] as const

const SEE_TOOLS = 'See One-time workstation setup, in CONTRIBUTING.md.'

/** What this check reads besides the workstation, which tests can replace. */
export interface OpsInputs {
  readonly localConfig: ReturnType<typeof readLocalConfig>
  readonly deployEnv: string | undefined
  readonly knownEnvironments: readonly string[]
  readonly read: ReadFile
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
    knownEnvironments: inputs.knownEnvironments,
  })
  if (target.status === 'unavailable') {
    yield problem(target.problem)
    return
  }
  yield fine(`The target environment is ${target.name}`)
  yield checkLiveConfig(inputs, target.name)

  if (isContinuousIntegration) {
    yield* checkTools(workstation, CI_TOOLS)
    if (workstation.hasCommand('aws')) {
      yield checkRole(workstation, target.name)
    }
    return
  }

  yield* checkTools(workstation, LOCAL_TOOLS)
  yield checkSecretsFile(inputs, target.name)

  const config = loadWorkstationConfig(target.name, inputs.read)
  if (config.status === 'unavailable') {
    yield problem(config.problem)
  } else if (workstation.hasCommand('aws')) {
    yield checkSignedIn(workstation, config.values.awsProfile)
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

function checkLiveConfig(inputs: OpsInputs, environment: string): Finding {
  const config = loadLiveConfig(environment, inputs.read)
  return config.status === 'loaded'
    ? fine(`The state bucket is ${config.values.stateBucket}`)
    : problem(config.problem)
}

function checkSecretsFile(inputs: OpsInputs, environment: string): Finding {
  const path = workstationSecretsPath(environment)
  return inputs.read(path) === undefined
    ? problem(`${path} doesn't exist. See Secrets, in CONTRIBUTING.md.`)
    : fine(`${path} exists`)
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
    knownEnvironments: knownEnvironments(),
    read: readRepositoryFile,
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
