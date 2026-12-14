/**
 * Reports whether the local config files hold valid values, changing nothing:
 * that the deploy environment that .env selects, if any, is one that envs/
 * defines, and that your workstation-config.yaml for it, if you deploy to it, is
 * valid, and has your own values, rather than the example's. Selecting none is
 * fine, since only deploying needs one. Each problem names its fix. Exits nonzero
 * if it finds a problem.
 *
 * CI has no local files, so there it checks only the DEPLOY_ENV variable, if it's
 * set.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 *
 * Usage, from anywhere in the repository:
 *
 *     mise check-configs
 */

import { fine, type Finding, problem, runCheck } from './check-runner.ts'
import {
  type DeployEnvironmentInputs,
  isDeployEnvironmentSelected,
  resolveDeployEnvironment,
} from './deploy-environment.ts'
import {
  knownEnvironments,
  loadWorkstationConfig,
  type ReadFile,
  readRepositoryFile,
  TEMPLATE_ENVIRONMENT,
  workstationConfigPath,
} from './environment-files.ts'
import {
  hostTerminal,
  isContinuousIntegration,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: check-configs [--quiet]

Reports whether the local config files hold valid values, without changing
anything.

  --quiet  print only what's wrong, if anything`

/** Checks the local config files, and returns the process's exit code. */
export function main(
  args: readonly string[],
  loadInputs: () => DeployEnvironmentInputs = hostInputs,
  terminal: Terminal = hostTerminal,
): number {
  return runCheck(
    { usage: USAGE, findings: () => check(loadInputs()) },
    args,
    terminal,
  )
}

/** Yields what it finds about each local config file. */
export function* check(inputs: DeployEnvironmentInputs): Generator<Finding> {
  if (!isDeployEnvironmentSelected(inputs)) {
    yield fine('No deploy environment is selected, which only deploying needs')
    return
  }

  const environment = resolveDeployEnvironment(inputs)
  if (environment.status === 'unavailable') {
    yield problem(environment.problem)
    return
  }
  yield fine(`The deploy environment is ${environment.name}`)

  if (!inputs.isContinuousIntegration) {
    yield checkWorkstationConfig(environment.name, inputs.read)
  }
}

// Having one is what marks a contributor as someone who deploys to the
// environment, so a missing one is fine.
function checkWorkstationConfig(environment: string, read: ReadFile): Finding {
  const path = workstationConfigPath(environment)
  if (read(path) === undefined) {
    return fine(
      `There's no ${path}, which only those who deploy to ${environment} need`,
    )
  }

  const config = loadWorkstationConfig(environment, read)
  if (config.status === 'unavailable') {
    return problem(config.problem)
  }
  const example = loadWorkstationConfig(TEMPLATE_ENVIRONMENT, read)
  const examples: Readonly<Record<string, string>> =
    example.status === 'loaded' ? example.values : {}
  const unchanged = Object.entries(config.values)
    .filter(([key, value]) => examples[key] === value)
    .map(([key]) => key)
  return unchanged.length === 0
    ? fine(`${path} has your own values`)
    : problem(
        `${path} still has the example's ${unchanged.join(' and ')}. Change it to your own.`,
      )
}

function hostInputs(): DeployEnvironmentInputs {
  return {
    deployEnv: process.env['DEPLOY_ENV'],
    isContinuousIntegration: isContinuousIntegration(),
    knownEnvironments: knownEnvironments(),
    read: readRepositoryFile,
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
