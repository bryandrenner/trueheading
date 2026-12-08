/**
 * Runs any AWS CLI command with AWS_PROFILE set to the deploy environment's AWS
 * profile, so that a command you run yourself can't use whichever credentials your
 * shell has, which could be another account's. CI signs in as a role, and has no
 * workstation config, so there it uses the process's credentials.
 *
 * It doesn't check that the profile is signed in. The AWS CLI says so if it isn't,
 * and `mise prep-session` signs it in.
 *
 * It says what it's acting as on stderr, so that `$(mise aws ...)` captures only
 * what the AWS CLI prints.
 *
 * Usage, from anywhere in the repository:
 *
 *     mise aws sts get-caller-identity
 *     mise aws logs tail /ecs/b2c-starter-dev-api --since 1h
 */

import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { awsEnvironment } from './deploy-runner.ts'
import {
  knownEnvironments,
  loadWorkstationConfig,
  readRepositoryFile,
} from './environment-files.ts'
import {
  resolveDeployEnvironment,
  type DeployEnvironmentInputs,
} from './deploy-environment.ts'
import {
  CommandFailedError,
  hostTerminal,
  isContinuousIntegration,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: aws-command <aws-cli-arguments...>

Runs an AWS CLI command as the deploy environment's AWS profile.`

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

/** What this reads from, and runs on, the host, which tests can replace. */
export interface AwsCommandHost extends DeployEnvironmentInputs {
  /** Leaves the command on the terminal, and returns its exit code. */
  run(args: readonly string[], awsProfile: string | undefined): number
}

/** Runs the AWS CLI, and returns the process's exit code. */
export function main(
  args: readonly string[],
  loadHost: () => AwsCommandHost = hostOfThisProcess,
  terminal: Terminal = hostTerminal,
): number {
  if (args[0] === '--help') {
    terminal.out(USAGE)
    return 0
  }
  if (args.length === 0) {
    terminal.err(USAGE)
    return 2
  }
  // The AWS CLI would let the flag win over the deploy environment's profile.
  if (args.some((arg) => arg === '--profile' || arg.startsWith('--profile='))) {
    terminal.err(
      'This chooses the profile from the deploy environment. To use another one, run the AWS CLI directly.',
    )
    return 2
  }

  try {
    return runAsDeployEnvironment(args, loadHost(), terminal)
  } catch (error) {
    if (error instanceof CommandFailedError) {
      terminal.err(error.message)
      return 1
    }
    throw error
  }
}

function runAsDeployEnvironment(
  args: readonly string[],
  host: AwsCommandHost,
  terminal: Terminal,
): number {
  const target = resolveDeployEnvironment(host)
  if (target.status === 'unavailable') {
    terminal.err(target.problem)
    return 1
  }

  if (host.isContinuousIntegration) {
    terminal.err(`==> aws in ${target.name}`)
    return host.run(args, undefined)
  }

  const config = loadWorkstationConfig(target.name, host.read)
  if (config.status === 'unavailable') {
    terminal.err(config.problem)
    return 1
  }

  const { awsProfile } = config.values
  terminal.err(`==> aws as ${awsProfile} in ${target.name}`)
  return host.run(args, awsProfile)
}

/** The AWS CLI on this workstation, or in this CI job. */
export function hostOfThisProcess(): AwsCommandHost {
  return {
    deployEnv: process.env['DEPLOY_ENV'],
    isContinuousIntegration: isContinuousIntegration(),
    knownEnvironments: knownEnvironments(),
    read: readRepositoryFile,
    run: (args, awsProfile) => {
      const result = spawnSync('aws', args, {
        cwd: REPOSITORY_ROOT,
        env: awsEnvironment(awsProfile),
        // Inherits the terminal, for a pager, a prompt, or `logs tail --follow`.
        stdio: 'inherit',
      })
      if (result.error !== undefined) {
        // Names only the subcommand, since the rest can hold anything.
        throw new CommandFailedError(['aws', ...args.slice(0, 2)])
      }
      return result.status ?? 1
    },
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
