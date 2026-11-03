/**
 * Runs OpenTofu on one configuration, against the target environment, with what
 * that environment's folder in envs/ holds. It always initializes first, and
 * always passes the environment's variables, since each configuration's backend
 * reads them.
 *
 * It never approves anything itself. Locally, `apply` and `destroy` show OpenTofu's
 * plan and prompt. In CI, where no one can answer, `-input=false` makes them fail
 * rather than wait.
 *
 * Usage, from the repository's root, through Nx:
 *
 *     nx plan infra-dns
 *     nx apply infra-dns
 *     nx destroy infra-dns
 */

import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import {
  knownEnvironments,
  liveObfuscatedPath,
  loadLiveConfig,
  loadWorkstationConfig,
  type ReadFile,
  readRepositoryFile,
  workstationSecretsPath,
} from './environment-files.ts'
import { isJsonObject } from './json-schema.ts'
import { readLocalConfig } from './local-config.ts'
import { resolveTargetEnvironment } from './target-environment.ts'
import {
  CommandFailedError,
  hostTerminal,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: tofu <plan|apply|destroy> <configuration> [--secrets] [--obfuscated]

Runs OpenTofu on a configuration, such as infra/dns, against the target environment.

  --secrets     with the environment's workstation-secrets.enc.yaml
  --obfuscated  with the environment's live-obfuscated.enc.yaml`

const ACTIONS: readonly string[] = ['plan', 'apply', 'destroy']

const CONFIGURATION_PATH = /^[a-z][a-z0-9/_-]*$/

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

/** What this reads from, and runs on, the host, which tests can replace. */
export interface TofuHost {
  readonly localConfig: ReturnType<typeof readLocalConfig>
  readonly deployEnv: string | undefined
  readonly isContinuousIntegration: boolean
  readonly knownEnvironments: readonly string[]
  readonly read: ReadFile
  /** Returns the decrypted file's keys and values. */
  decrypt(path: string): Readonly<Record<string, string>>
  /** Leaves the command on the terminal, and returns its exit code. */
  run(
    command: readonly string[],
    environment: Readonly<Record<string, string>>,
  ): number
}

interface Invocation {
  readonly action: string
  readonly configuration: string
  readonly secrets: boolean
  readonly obfuscated: boolean
}

/** Runs OpenTofu, and returns the process's exit code. */
export function main(
  args: readonly string[],
  loadHost: () => TofuHost = hostOfThisProcess,
  terminal: Terminal = hostTerminal,
): number {
  let invocation: Invocation | 'help'
  try {
    invocation = parseArguments(args)
  } catch (error) {
    terminal.err(`${(error as Error).message}\n\n${USAGE}`)
    return 2
  }
  if (invocation === 'help') {
    terminal.out(USAGE)
    return 0
  }

  try {
    return runTofu(invocation, loadHost(), terminal)
  } catch (error) {
    if (error instanceof CommandFailedError) {
      terminal.err(error.message)
      return 1
    }
    throw error
  }
}

function parseArguments(args: readonly string[]): Invocation | 'help' {
  const { values, positionals } = parseArgs({
    args: [...args],
    options: {
      secrets: { type: 'boolean', default: false },
      obfuscated: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
    allowPositionals: true,
  })
  if (values.help) {
    return 'help'
  }

  const [action, configuration, ...rest] = positionals
  if (action === undefined || !ACTIONS.includes(action)) {
    throw new Error(`Unknown action: ${action ?? '(none)'}`)
  }
  if (configuration === undefined || !CONFIGURATION_PATH.test(configuration)) {
    throw new Error(`Unknown configuration: ${configuration ?? '(none)'}`)
  }
  if (rest.length > 0) {
    throw new Error(`Unexpected argument: ${rest.join(' ')}`)
  }
  return {
    action,
    configuration,
    secrets: values.secrets,
    obfuscated: values.obfuscated,
  }
}

function runTofu(
  { action, configuration, secrets, obfuscated }: Invocation,
  host: TofuHost,
  terminal: Terminal,
): number {
  const target = resolveTargetEnvironment(host)
  if (target.status === 'unavailable') {
    terminal.err(target.problem)
    return 1
  }

  const variables = `${target.name}.tfvars`
  if (host.read(`${configuration}/${variables}`) === undefined) {
    terminal.err(`${configuration} has no ${variables}.`)
    return 1
  }

  const liveConfig = loadLiveConfig(target.name, host.read)
  if (liveConfig.status === 'unavailable') {
    terminal.err(liveConfig.problem)
    return 1
  }

  const encryptedFiles = [
    ...(secrets ? [workstationSecretsPath(target.name)] : []),
    ...(obfuscated ? [liveObfuscatedPath(target.name)] : []),
  ]
  for (const path of encryptedFiles) {
    if (host.read(path) === undefined) {
      terminal.err(`${path} doesn't exist. See Secrets, in CONTRIBUTING.md.`)
      return 1
    }
  }

  // CI signs in as a role, rather than through a profile.
  let awsProfile: Record<string, string> = {}
  if (!host.isContinuousIntegration) {
    const config = loadWorkstationConfig(target.name, host.read)
    if (config.status === 'unavailable') {
      terminal.err(config.problem)
      return 1
    }
    awsProfile = { AWS_PROFILE: config.values.awsProfile }
  }

  const environment = {
    ...awsProfile,
    ...Object.assign({}, ...encryptedFiles.map((path) => host.decrypt(path))),
  } as Record<string, string>

  const tofu = (subcommand: string, ...flags: readonly string[]): string[] => [
    'tofu',
    `-chdir=${configuration}`,
    subcommand,
    ...flags,
    `-var-file=${variables}`,
  ]

  terminal.out(`==> ${action} ${configuration} in ${target.name}`)
  // -reconfigure points this checkout's copy of the configuration at the selected
  // environment's bucket. Without it, OpenTofu refuses to run after a switch, since
  // the bucket differs from the last one. It moves no state, unlike -migrate-state.
  const initialized = host.run(
    tofu(
      'init',
      '-input=false',
      '-reconfigure',
      `-backend-config=bucket=${liveConfig.values.stateBucket}`,
    ),
    environment,
  )
  if (initialized !== 0) {
    return initialized
  }
  return host.run(
    tofu(action, ...(host.isContinuousIntegration ? ['-input=false'] : [])),
    environment,
  )
}

function hostOfThisProcess(): TofuHost {
  return {
    localConfig: readLocalConfig(),
    deployEnv: process.env['DEPLOY_ENV'],
    isContinuousIntegration: (process.env['CI'] ?? '') !== '',
    knownEnvironments: knownEnvironments(),
    read: readRepositoryFile,
    decrypt: decryptWithSops,
    run: (command, environment) => {
      const [file, ...args] = command
      const result = spawnSync(file ?? '', args, {
        cwd: REPOSITORY_ROOT,
        env: { ...process.env, ...environment },
        // Inherits the terminal, so that OpenTofu's prompt can be answered.
        stdio: 'inherit',
      })
      if (result.error !== undefined) {
        throw new CommandFailedError(command)
      }
      return result.status ?? 1
    },
  }
}

// Each key is an environment variable, for what OpenTofu runs. Decrypting here,
// rather than through `sops exec-env`, avoids nesting a shell for each file.
function decryptWithSops(path: string): Record<string, string> {
  const command = ['sops', 'decrypt', '--output-type', 'json', path]
  const [file, ...args] = command
  const result = spawnSync(file ?? '', args, {
    cwd: REPOSITORY_ROOT,
    encoding: 'utf8',
    stdio: ['inherit', 'pipe', 'inherit'],
  })
  if (result.error !== undefined || result.status !== 0) {
    throw new CommandFailedError(command)
  }

  // Names only the command, since a parser's error can quote what it read.
  let decrypted: unknown
  try {
    decrypted = JSON.parse(result.stdout)
  } catch {
    throw new CommandFailedError(command)
  }
  if (
    !isJsonObject(decrypted) ||
    !Object.values(decrypted).every((value) => typeof value === 'string')
  ) {
    throw new CommandFailedError(command)
  }
  return decrypted as Record<string, string>
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
