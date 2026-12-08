/**
 * Creates your secrets file for the deploy environment, if you deploy to it, and
 * it's missing: a copy of the example's, encrypted with SOPS. It can't fill in
 * the values, which only you have, so `mise check-secrets` then names each one
 * that's still the example's. If SOPS can't encrypt the copy, this deletes it.
 *
 * Having a workstation-config.yaml for the environment is what marks a
 * contributor as someone who deploys to it, so without one, this does nothing.
 * Nor does it in CI, which provides its own secrets.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 *
 * Usage, from anywhere in the repository:
 *
 *     mise init-secrets
 */

import { copyFileSync, constants, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  type DeployEnvironmentInputs,
  resolveDeployEnvironment,
} from './deploy-environment.ts'
import {
  knownEnvironments,
  readRepositoryFile,
  TEMPLATE_ENVIRONMENT,
  workstationConfigPath,
  workstationSecretsPath,
} from './environment-files.ts'
import { hostSops, type Sops } from './sops.ts'
import {
  hostTerminal,
  isContinuousIntegration,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: init-secrets

Creates your secrets file for the deploy environment, if you deploy to it, and
it's missing, from the example, encrypted.`

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

/** What creating the file touches, which tests can replace. */
export interface InitSecretsHost extends DeployEnvironmentInputs {
  readonly sops: Pick<Sops, 'encryptInPlace'>
  /** Copies a file, by their paths from the repository's root. */
  copy(from: string, to: string): void
  remove(path: string): void
}

/** Creates the file, if it should, and returns the process's exit code. */
export function main(
  args: readonly string[],
  loadHost: () => InitSecretsHost = hostOfThisProcess,
  terminal: Terminal = hostTerminal,
): number {
  if (args[0] === '--help') {
    terminal.out(USAGE)
    return 0
  }
  if (args.length > 0) {
    terminal.err(USAGE)
    return 2
  }

  const host = loadHost()
  if (host.isContinuousIntegration) {
    return 0
  }
  const environment = resolveDeployEnvironment(host)
  if (environment.status === 'unavailable') {
    terminal.err(environment.problem)
    return 1
  }

  const path = workstationSecretsPath(environment.name)
  if (
    host.read(workstationConfigPath(environment.name)) === undefined ||
    host.read(path) !== undefined
  ) {
    return 0
  }
  return create(path, host, terminal)
}

function create(path: string, host: InitSecretsHost, terminal: Terminal) {
  host.copy(workstationSecretsPath(TEMPLATE_ENVIRONMENT), path)
  if (!host.sops.encryptInPlace(path)) {
    host.remove(path)
    terminal.err(
      `SOPS couldn't encrypt a copy of the example's secrets as ${path}, so it isn't created. Set up SOPS as Get operator access, in docs/engineering/how-tos/deploying.md, describes, then run: mise prep-secrets`,
    )
    return 1
  }
  terminal.out(`==> Created ${path} from the example's, encrypted`)
  return 0
}

function hostOfThisProcess(): InitSecretsHost {
  return {
    deployEnv: process.env['DEPLOY_ENV'],
    isContinuousIntegration: isContinuousIntegration(),
    knownEnvironments: knownEnvironments(),
    read: readRepositoryFile,
    sops: hostSops,
    // Never over a file that appeared since this looked.
    copy: (from, to) => {
      copyFileSync(
        `${REPOSITORY_ROOT}${from}`,
        `${REPOSITORY_ROOT}${to}`,
        constants.COPYFILE_EXCL,
      )
    },
    remove: (path) => {
      rmSync(`${REPOSITORY_ROOT}${path}`, { force: true })
    },
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
