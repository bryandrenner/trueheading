/**
 * What the deploy scripts share: their arguments, their exit codes, the AWS
 * credentials that they act with, and how they run the AWS CLI.
 *
 * On a workstation, they use the AWS profile in the environment's
 * workstation-config.yaml, and fail without one, rather than falling back on
 * whichever credentials the shell has, which could be another account's. CI signs
 * in as a role, and has no such file, so there they use the process's credentials.
 */

import { spawnSync, type SpawnSyncReturns } from 'node:child_process'
import {
  loadWorkstationConfig,
  type ReadFile,
  readRepositoryFile,
} from './environment-files.ts'
import { CommandFailedError, type Terminal } from './workstation.ts'

/** The prefix of what the configurations name, such as each registry. */
export const PROJECT = 'b2c-starter'

const DEPLOYABLE_NAME = /^[a-z][a-z0-9-]*$/

const ENVIRONMENT_NAME = /^[a-z][a-z0-9]*$/

/** What decides the AWS credentials, which tests can replace. */
export interface DeployInputs {
  readonly isContinuousIntegration: boolean
  readonly read: ReadFile
}

/** What a deploy script acts on. */
export interface DeployTarget {
  readonly deployable: string
  readonly environment: string
}

/** What makes one deploy script different from another. */
export interface DeployCommand {
  readonly usage: string
  /** Returns the exit code. Without a profile, it uses the process's credentials. */
  run(target: DeployTarget, awsProfile: string | undefined): number
}

/** Runs a deploy script, and returns the process's exit code. */
export function runDeployCommand(
  command: DeployCommand,
  args: readonly string[],
  loadInputs: () => DeployInputs,
  terminal: Terminal,
): number {
  if (args[0] === '--help') {
    terminal.out(command.usage)
    return 0
  }

  const [deployable, environment, ...rest] = args
  if (
    deployable === undefined ||
    environment === undefined ||
    rest.length > 0
  ) {
    terminal.err(command.usage)
    return 2
  }
  if (!DEPLOYABLE_NAME.test(deployable)) {
    terminal.err(
      "The deployable's name must be its Nx project's name, such as public-website.",
    )
    return 2
  }
  // Also catches the target's placeholder, which Nx leaves as it is when the
  // command has no --environment.
  if (!ENVIRONMENT_NAME.test(environment)) {
    terminal.err(
      "The environment's name must be lowercase letters and digits, starting with a letter, such as dev.",
    )
    return 2
  }

  const inputs = loadInputs()
  const config = inputs.isContinuousIntegration
    ? undefined
    : loadWorkstationConfig(environment, inputs.read)
  if (config?.status === 'unavailable') {
    terminal.err(config.problem)
    return 1
  }

  try {
    return command.run({ deployable, environment }, config?.values.awsProfile)
  } catch (error) {
    if (error instanceof CommandFailedError) {
      terminal.err(error.message)
      return 1
    }
    throw error
  }
}

export function hostDeployInputs(): DeployInputs {
  return {
    isContinuousIntegration: (process.env['CI'] ?? '') !== '',
    read: readRepositoryFile,
  }
}

/** Runs the AWS CLI, and returns the JSON that it printed. */
export function awsJson(
  args: readonly string[],
  awsProfile: string | undefined,
): unknown {
  const printed = awsOutput([...args, '--output', 'json'], awsProfile).trim()
  try {
    return printed === '' ? null : (JSON.parse(printed) as unknown)
  } catch {
    throw awsFailed(args)
  }
}

/**
 * Runs the AWS CLI, and returns what it printed. It inherits stderr, so that the
 * CLI says what went wrong.
 */
export function awsOutput(
  args: readonly string[],
  awsProfile: string | undefined,
): string {
  const result = spawnAws(args, awsProfile, 'inherit')
  if (result.error !== undefined || result.status !== 0) {
    throw awsFailed(args)
  }
  return result.stdout
}

/** Runs the AWS CLI, for a caller that has to read why it failed. */
export function spawnAws(
  args: readonly string[],
  awsProfile: string | undefined,
  stderr: 'inherit' | 'pipe',
): SpawnSyncReturns<string> {
  return spawnSync('aws', args, {
    encoding: 'utf8',
    env: awsEnvironment(awsProfile),
    stdio: ['inherit', 'pipe', stderr],
  })
}

/** What the AWS CLI runs with. Without a profile, it's the process's credentials. */
export function awsEnvironment(
  awsProfile: string | undefined,
): NodeJS.ProcessEnv {
  return awsProfile === undefined
    ? process.env
    : { ...process.env, AWS_PROFILE: awsProfile }
}

// Names only the subcommand, since the rest can hold a whole task definition.
export function awsFailed(args: readonly string[]): CommandFailedError {
  return new CommandFailedError(['aws', ...args.slice(0, 2)])
}
