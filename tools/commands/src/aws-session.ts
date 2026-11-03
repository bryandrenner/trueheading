/**
 * Signs in to the target environment's AWS profile, or out of AWS, for `just
 * session-up` and `just session-down`. A contributor with no `ops` section in the
 * local configuration doesn't deploy, so this does nothing for them.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 *
 * Usage, from anywhere in the repository, as part of:
 *
 *     just session-up
 *     just session-down
 */

import { spawnSync } from 'node:child_process'
import {
  knownEnvironments,
  loadWorkstationConfig,
  type ReadFile,
  readRepositoryFile,
} from './environment-files.ts'
import { type LocalConfig, readLocalConfig } from './local-config.ts'
import { resolveTargetEnvironment } from './target-environment.ts'
import {
  CommandFailedError,
  hostTerminal,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: aws-session sign-in|sign-out

Signs in to the target environment's AWS profile, or out of AWS.`

/** The AWS CLI, behind an interface that tests can replace. */
export interface AwsCli {
  isSignedIn(profile: string): boolean
  signIn(profile: string): void
  signOut(): void
}

/** What this reads, which tests can replace. */
export interface SessionInputs {
  readonly localConfig: LocalConfig
  readonly deployEnv: string | undefined
  readonly knownEnvironments: readonly string[]
  readonly read: ReadFile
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

  const inputs = loadInputs()
  const { localConfig } = inputs
  // Having no local configuration yet doesn't stop anyone starting a session.
  if (localConfig.status === 'missing') {
    return 0
  }
  if (localConfig.status === 'invalid') {
    terminal.err(
      `The local configuration is invalid: ${localConfig.issues.join('; ')}. Correct config/local.json.`,
    )
    return 1
  }
  if (localConfig.settings['ops'] === undefined) {
    return 0
  }

  try {
    if (command === 'sign-out') {
      aws.signOut()
      return 0
    }

    const profile = selectedProfile(inputs)
    if (profile.status === 'unavailable') {
      terminal.err(profile.problem)
      return 1
    }
    if (!aws.isSignedIn(profile.values.awsProfile)) {
      aws.signIn(profile.values.awsProfile)
    }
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

function selectedProfile(
  inputs: SessionInputs,
): ReturnType<typeof loadWorkstationConfig> {
  const target = resolveTargetEnvironment({
    ...inputs,
    isContinuousIntegration: false,
  })
  return target.status === 'unavailable'
    ? target
    : loadWorkstationConfig(target.name, inputs.read)
}

function hostInputs(): SessionInputs {
  return {
    localConfig: readLocalConfig(),
    deployEnv: process.env['DEPLOY_ENV'],
    knownEnvironments: knownEnvironments(),
    read: readRepositoryFile,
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
