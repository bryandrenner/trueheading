/**
 * Reports whether this contributor can act on the deploy environment, changing
 * nothing. Each problem names its fix. Exits nonzero if it finds a problem.
 *
 * mise installs the tools that only deploying needs with the rest, before any
 * task runs, but an Nx target can run outside a task, so this checks for them
 * too, before a deployment gets partway.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 *
 * Usage, from anywhere in the repository:
 *
 *     mise check-deploy-env
 */

import { fine, type Finding, problem, runCheck } from './check-runner.ts'
import {
  knownEnvironments,
  loadLiveConfig,
  loadWorkstationConfig,
  type ReadFile,
  readRepositoryFile,
  workstationConfigPath,
  workstationSecretsPath,
} from './environment-files.ts'
import { resolveDeployEnvironment } from './deploy-environment.ts'
import {
  CommandFailedError,
  HostWorkstation,
  hostTerminal,
  type Terminal,
  type Workstation,
} from './workstation.ts'

const USAGE = `Usage: check-deploy-env [--quiet]

Reports whether you can act on the deploy environment, without changing anything.

  --quiet  print only what's wrong, if anything`

const LOCAL_TOOLS = ['aws', 'sops'] as const

const CI_TOOLS = ['aws'] as const

const SEE_TOOLS = 'See Workstation prerequisites, in CONTRIBUTING.md.'

/** What this check reads besides the workstation, which tests can replace. */
export interface DeployEnvironmentAccessInputs {
  readonly deployEnv: string | undefined
  readonly knownEnvironments: readonly string[]
  readonly read: ReadFile
}

/** Checks access to the deploy environment, and returns the exit code. */
export function main(
  args: readonly string[],
  workstation: Workstation = new HostWorkstation(),
  loadInputs: () => DeployEnvironmentAccessInputs = hostInputs,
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
  inputs: DeployEnvironmentAccessInputs,
): Generator<Finding> {
  const isContinuousIntegration = workstation.isContinuousIntegration()
  const tools = isContinuousIntegration ? CI_TOOLS : LOCAL_TOOLS
  const target = resolveDeployEnvironment({
    ...inputs,
    isContinuousIntegration,
  })
  if (target.status === 'unavailable') {
    yield problem(target.problem)
    // Every environment needs these, so name them now, rather than next time.
    yield* checkTools(workstation, tools)
    return
  }
  yield fine(`The deploy environment is ${target.name}`)
  yield checkLiveConfig(inputs, target.name)
  yield* checkTools(workstation, tools)

  if (isContinuousIntegration) {
    if (workstation.hasCommand('aws')) {
      yield checkRole(workstation, target.name)
    }
    return
  }

  // In the order to fix them, since `mise prep-secrets` and `mise prep-session` do
  // nothing for someone with no config.
  const config = loadWorkstationConfig(target.name, inputs.read)
  yield config.status === 'unavailable'
    ? problem(config.problem)
    : fine(`${workstationConfigPath(target.name)} is valid`)
  yield checkSecretsFile(inputs, target.name)
  if (config.status === 'loaded' && workstation.hasCommand('aws')) {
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

function checkLiveConfig(
  inputs: DeployEnvironmentAccessInputs,
  environment: string,
): Finding {
  const config = loadLiveConfig(environment, inputs.read)
  return config.status === 'loaded'
    ? fine(`The state bucket is ${config.values.stateBucket}`)
    : problem(config.problem)
}

function checkSecretsFile(
  inputs: DeployEnvironmentAccessInputs,
  environment: string,
): Finding {
  const path = workstationSecretsPath(environment)
  return inputs.read(path) === undefined
    ? problem(`${path} doesn't exist. Create it with: mise prep-secrets`)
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
        `The AWS profile ${awsProfile} isn't signed in. Sign in with: mise prep-session`,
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

function hostInputs(): DeployEnvironmentAccessInputs {
  return {
    deployEnv: process.env['DEPLOY_ENV'],
    knownEnvironments: knownEnvironments(),
    read: readRepositoryFile,
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
