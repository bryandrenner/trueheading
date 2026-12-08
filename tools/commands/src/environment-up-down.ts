/**
 * Brings an environment's disposable, hourly-charged configurations up or down,
 * each in its turn, so that tearing them down while no one's using the environment
 * is one command. The ones before them, such as dns, cost-alerts, network, and
 * database, are left alone, so the database's data survives. OpenTofu still shows
 * each plan, and asks before changing anything. See
 * docs/engineering/how-tos/infrastructure.md.
 *
 * Usage, from anywhere in the repository:
 *
 *     mise env-down dev
 *     mise env-up dev
 */

import { main as runCheckDeployEnv } from './check-deploy-env.ts'
import { main as runTofu } from './tofu.ts'
import { hostTerminal, type Terminal } from './workstation.ts'

const USAGE = `Usage: environment-up-down <up|down> <environment>

Applies or destroys the environment's hourly-charged configurations, each in its
turn. OpenTofu shows each plan, and asks before changing anything.`

// In the order they're applied, and the reverse of the order they're destroyed.
// Each deployable's configuration uses the platform's resources, and its rules
// reference the platform's security groups, so it's applied after the platform,
// and destroyed before it. The DB migrator's costs nothing by the hour, but goes
// with the other deployables', so its registry doesn't outlive theirs.
//
// The database is charged by the hour too, but it isn't here, since destroying it
// would delete its data. It keeps the network's VPC and subnets in use, so the
// network isn't here either.
const HOURLY_CHARGED_CONFIGURATIONS: readonly string[] = [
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

/** What this runs, which tests can replace. Each returns its exit code. */
export interface EnvironmentCommands {
  checkDeployEnv(environment: string): number
  tofu(action: TofuAction, configuration: string, environment: string): number
}

interface Invocation {
  readonly direction: 'up' | 'down'
  readonly environment: string
}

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

  const invocation = parseArguments(args)
  if (invocation === undefined) {
    terminal.err(USAGE)
    return 2
  }

  const { direction, environment } = invocation
  const checked = commands.checkDeployEnv(environment)
  if (checked !== 0) {
    return checked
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

function parseArguments(args: readonly string[]): Invocation | undefined {
  const [direction, environment, ...rest] = args
  // An empty name would fall through to the selection in .env, which would act
  // on an environment that the command doesn't name.
  if (
    (direction !== 'up' && direction !== 'down') ||
    environment === undefined ||
    environment === '' ||
    rest.length > 0
  ) {
    return undefined
  }
  return { direction, environment }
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
// priority over the selection in .env, so this acts on the one that's named.
function hostCommands(): EnvironmentCommands {
  return {
    checkDeployEnv: (environment) => {
      process.env['DEPLOY_ENV'] = environment
      return runCheckDeployEnv(['--quiet'])
    },
    tofu: (action, configuration, environment) => {
      process.env['DEPLOY_ENV'] = environment
      return runTofu([action, configuration])
    },
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
