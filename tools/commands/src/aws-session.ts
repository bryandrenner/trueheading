/**
 * Signs in to the deploy environment's AWS profile, or out of AWS, for `mise
 * start-session` and `mise stop-session`. A contributor who has selected no deploy
 * environment, or has no workstation-config.yaml for it, doesn't deploy, so this
 * does nothing for them.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 *
 * Usage, from anywhere in the repository, as part of:
 *
 *     mise prep-session
 *     mise stop-session
 */

import { spawnSync } from 'node:child_process'
import {
  knownEnvironments,
  loadWorkstationConfig,
  type ReadFile,
  readRepositoryFile,
  reportShellAwsProfile,
  workstationConfigPath,
} from './environment-files.ts'
import {
  isDeployEnvironmentSelected,
  resolveDeployEnvironment,
} from './deploy-environment.ts'
import {
  CommandFailedError,
  hostTerminal,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: aws-session sign-in|sign-out

Signs in to the deploy environment's AWS profile, or out of AWS.`

/** The AWS CLI, behind an interface that tests can replace. */
export interface AwsCli {
  isSignedIn(profile: string): boolean
  signIn(profile: string): void
  signOut(): void
}

/** What this reads, which tests can replace. */
export interface SessionInputs {
  readonly deployEnv: string | undefined
  readonly knownEnvironments: readonly string[]
  readonly read: ReadFile
  readonly shellAwsProfile: string | undefined
}

/** Runs a command, and returns the process's exit code. */
export function main(
  args: readonly string[],
  aws: AwsCli = new HostAwsCli(),
  loadInputs: () => SessionInputs = hostInputs,
  terminal: Terminal = hostTerminal,
): number {
  const [command, ...rest] = args
  if (command === '--help') {
    terminal.out(USAGE)
    return 0
  }
  if ((command !== 'sign-in' && command !== 'sign-out') || rest.length > 0) {
    terminal.err(USAGE)
    return 2
  }

  const inputs = { ...loadInputs(), isContinuousIntegration: false }
  if (!isDeployEnvironmentSelected(inputs)) {
    return 0
  }
  const target = resolveDeployEnvironment(inputs)
  if (target.status === 'unavailable') {
    // Signing out needs no valid selection. Signing in does.
    if (command === 'sign-out') {
      return 0
    }
    terminal.err(target.problem)
    return 1
  }

  if (inputs.read(workstationConfigPath(target.name)) === undefined) {
    return 0
  }

  try {
    if (command === 'sign-out') {
      aws.signOut()
      return 0
    }

    const config = loadWorkstationConfig(target.name, inputs.read)
    if (config.status === 'unavailable') {
      terminal.err(config.problem)
      return 1
    }
    if (!aws.isSignedIn(config.values.awsProfile)) {
      aws.signIn(config.values.awsProfile)
    }
    reportShellAwsProfile(
      inputs.shellAwsProfile,
      config.values.awsProfile,
      terminal,
    )
    return 0
  } catch (error) {
    if (error instanceof CommandFailedError) {
      terminal.err(error.message)
      return 1
    }
    throw error
  }
}

export class HostAwsCli implements AwsCli {
  isSignedIn(profile: string): boolean {
    return (
      spawnSync('aws', ['sts', 'get-caller-identity', '--profile', profile], {
        stdio: 'ignore',
      }).status === 0
    )
  }

  // Inherits the terminal, since signing in opens a browser, and says so.
  signIn(profile: string): void {
    run(['sso', 'login', '--profile', profile])
  }

  // AWS's only way out: it removes every cached SSO token on this workstation,
  // rather than one profile's.
  signOut(): void {
    run(['sso', 'logout'])
  }
}

function hostInputs(): SessionInputs {
  return {
    deployEnv: process.env['DEPLOY_ENV'],
    knownEnvironments: knownEnvironments(),
    read: readRepositoryFile,
    shellAwsProfile: process.env['AWS_PROFILE'],
  }
}

function run(args: readonly string[]): void {
  const result = spawnSync('aws', args, { stdio: 'inherit' })
  if (result.error !== undefined || result.status !== 0) {
    throw new CommandFailedError(['aws', ...args])
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
