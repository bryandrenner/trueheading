/**
 * Brings the selected deploy environment's disposable, hourly-charged
 * configurations up or down, each in its turn, so that tearing them down while no
 * one's using the environment is one command. The ones before them, such as dns,
 * cost-alerts, network, and database, are left alone, so the database's data
 * survives. It has the contributor confirm the deploy environment once, up front,
 * and OpenTofu still shows each plan, and asks before changing anything. In CI,
 * it asks nothing. See docs/engineering/how-tos/infrastructure.md.
 *
 * Usage, from anywhere in the repository:
 *
 *     mise destroy-deploy-env
 *     mise provision-deploy-env
 */

import { main as runCheckDeployEnv } from './check-deploy-env.ts'
import {
  confirmDeployEnvironment,
  type DeployEnvironment,
  resolveDeployEnvironment,
} from './deploy-environment.ts'
import { knownEnvironments, readRepositoryFile } from './environment-files.ts'
import { main as runTofu } from './tofu.ts'
import {
  type Ask,
  askOnTerminal,
  HostWorkstation,
  hostTerminal,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: environment-up-down <up|down>

Applies or destroys the selected deploy environment's hourly-charged
configurations, each in its turn. OpenTofu shows each plan, and asks before
changing anything.`

// In the order they're applied, and the reverse of the order they're destroyed.
// Each deployable's configuration uses the platform's resources, and its rules
// reference the platform's security groups, so it's applied after the platform,
// and destroyed before it. The DB migrator's costs nothing by the hour, but goes
// with the other deployables', so its registry doesn't outlive theirs.
//
// The database is charged by the hour too, but it isn't here, since destroying it
// would delete its data. It keeps the network's VPC and subnets in use, so the
// network isn't here either.
export const HOURLY_CHARGED_CONFIGURATIONS: readonly string[] = [
  'infra/egress',
  'infra/platform',
  'apps/db-migrator/infra',
  'apps/api/infra',
  'apps/public-website/infra',
]

// Each deployable's registry comes back empty, and its service starts on a
// placeholder image, so nothing is served until a rollout.
const ROLL_OUT_REMINDER =
  '==> To serve the deployables again, roll out main: gh workflow run deploy.yml --ref main'

type TofuAction = 'apply' | 'destroy'

/** What this reads and runs, which tests can replace. Each run returns its exit code. */
export interface EnvironmentCommands {
  readonly isContinuousIntegration: boolean
  readonly ask: Ask
  deployEnvironment(): DeployEnvironment
  checkDeployEnv(environment: string): number
  /** Runs OpenTofu, with the deploy environment already confirmed. */
  tofu(action: TofuAction, configuration: string, environment: string): number
}

type Direction = 'up' | 'down'

/** Brings the environment up or down, and returns the process's exit code. */
export function main(
  args: readonly string[],
  commands: EnvironmentCommands = hostCommands(),
  terminal: Terminal = hostTerminal,
): number {
  if (args[0] === '--help') {
    terminal.out(USAGE)
    return 0
  }

  const direction = parseArguments(args)
  if (direction === undefined) {
    terminal.err(USAGE)
    return 2
  }

  const selected = commands.deployEnvironment()
  if (selected.status === 'unavailable') {
    terminal.err(selected.problem)
    return 1
  }
  const environment = selected.name

  const checked = commands.checkDeployEnv(environment)
  if (checked !== 0) {
    return checked
  }

  const change = direction === 'up' ? 'applies' : 'destroys'
  if (
    !commands.isContinuousIntegration &&
    !confirmDeployEnvironment(
      environment,
      `This ${change} ${HOURLY_CHARGED_CONFIGURATIONS.join(', ')}`,
      commands.ask,
      terminal,
    )
  ) {
    return 1
  }

  if (direction === 'down') {
    return runInTurn(
      'destroy',
      [...HOURLY_CHARGED_CONFIGURATIONS].reverse(),
      environment,
      commands,
    )
  }

  const applied = runInTurn(
    'apply',
    HOURLY_CHARGED_CONFIGURATIONS,
    environment,
    commands,
  )
  if (applied === 0) {
    terminal.out(ROLL_OUT_REMINDER)
  }
  return applied
}

function parseArguments(args: readonly string[]): Direction | undefined {
  const [direction, ...rest] = args
  return (direction === 'up' || direction === 'down') && rest.length === 0
    ? direction
    : undefined
}

// Stops at the first failure, since each configuration relies on the ones before
// it, and returns that failure's exit code.
function runInTurn(
  action: TofuAction,
  configurations: readonly string[],
  environment: string,
  commands: EnvironmentCommands,
): number {
  for (const configuration of configurations) {
    const exitCode = commands.tofu(action, configuration, environment)
    if (exitCode !== 0) {
      return exitCode
    }
  }
  return 0
}

// DEPLOY_ENV is how both commands learn the deploy environment, and it takes
// priority over the selection in .env. Setting it to the one that was confirmed
// keeps a selection made in another shell, while this runs, from redirecting it.
function hostCommands(): EnvironmentCommands {
  const isContinuousIntegration =
    new HostWorkstation().isContinuousIntegration()
  return {
    isContinuousIntegration,
    ask: askOnTerminal,
    deployEnvironment: () =>
      resolveDeployEnvironment({
        deployEnv: process.env['DEPLOY_ENV'],
        isContinuousIntegration,
        knownEnvironments: knownEnvironments(),
        read: readRepositoryFile,
      }),
    checkDeployEnv: (environment) => {
      process.env['DEPLOY_ENV'] = environment
      return runCheckDeployEnv(['--quiet'])
    },
    tofu: (action, configuration, environment) => {
      process.env['DEPLOY_ENV'] = environment
      return runTofu([action, configuration], undefined, undefined, {
        isDeployEnvironmentConfirmed: true,
      })
    },
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
