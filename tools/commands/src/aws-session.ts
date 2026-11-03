/**
 * Signs in to, or out of, the AWS profile in the local configuration's `ops`
 * section, for `just session-up` and `just session-down`. A contributor without
 * that section doesn't deploy, so this does nothing for them.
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
import { type LocalConfig, readLocalConfig } from './local-config.ts'
import {
  CommandFailedError,
  hostTerminal,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: aws-session sign-in|sign-out

Signs in to, or out of, the AWS profile in the ops section of config/local.json.`

/** The AWS CLI, behind an interface that tests can replace. */
export interface AwsCli {
  isSignedIn(profile: string): boolean
  signIn(profile: string): void
  signOut(): void
}

/** Runs a command, and returns the process's exit code. */
export function main(
  args: readonly string[],
  aws: AwsCli = new HostAwsCli(),
  loadLocalConfig: () => LocalConfig = readLocalConfig,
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

  const localConfig = loadLocalConfig()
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

  // The schema requires this field whenever the section is present.
  const ops = localConfig.settings['ops'] as { awsProfile: string } | undefined
  if (ops === undefined) {
    return 0
  }

  try {
    if (command === 'sign-out') {
      aws.signOut()
    } else if (!aws.isSignedIn(ops.awsProfile)) {
      aws.signIn(ops.awsProfile)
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

function run(args: readonly string[]): void {
  const result = spawnSync('aws', args, { stdio: 'inherit' })
  if (result.error !== undefined || result.status !== 0) {
    throw new CommandFailedError(['aws', ...args])
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
