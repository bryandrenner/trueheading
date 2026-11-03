/**
 * Runs OpenTofu on one configuration, against the target environment, with what
 * that environment's folder in envs/ holds. Its settings reach OpenTofu as
 * variables, along with any `<environment>.tfvars` beside the configuration, for
 * what only that configuration needs.
 *
 * It never approves anything itself. Locally, `apply` and `destroy` show OpenTofu's
 * plan and prompt. In CI, where no one can answer, `-input=false` makes them fail
 * rather than wait.
 *
 * Usage, from the repository's root:
 *
 *     nx plan infra-dns
 *     nx apply infra-dns
 *     nx destroy infra-dns
 *     just tofu infra/dns output name_servers
 */

import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  knownEnvironments,
  liveObfuscatedPath,
  loadLiveConfig,
  loadWorkstationConfig,
  type LiveConfig,
  type ReadFile,
  readRepositoryFile,
  workstationSecretsPath,
} from './environment-files.ts'
import { isJsonObject } from './json-schema.ts'
import { resolveTargetEnvironment } from './target-environment.ts'
import {
  CommandFailedError,
  hostTerminal,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: tofu <plan|apply|destroy> <configuration>
       tofu run <configuration> <opentofu-command> [arguments...]

Runs OpenTofu on a configuration, such as infra/dns, against the target environment.
The first form initializes first. The second runs just what you name.`

const ACTIONS: readonly string[] = ['plan', 'apply', 'destroy']

const CONFIGURATION_PATH = /^[a-z][a-z0-9/_-]*$/

// Only these accept -var-file, and they fail without what it holds.
const COMMANDS_THAT_TAKE_VARIABLES: readonly string[] = [
  'apply',
  'console',
  'destroy',
  'import',
  'init',
  'output',
  'plan',
  'refresh',
]

// So that an operator without the key to these can run everything else.
const CONFIGURATIONS_WITH_OBFUSCATED_VALUES: readonly string[] = [
  'infra/cost-alerts',
]

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

/** What this reads from, and runs on, the host, which tests can replace. */
export interface TofuHost {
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

type Invocation =
  | {
      readonly kind: 'action'
      readonly action: string
      readonly configuration: string
    }
  | {
      readonly kind: 'pass-through'
      readonly configuration: string
      readonly subcommand: string
      readonly args: readonly string[]
    }

/** Runs OpenTofu, and returns the process's exit code. */
export function main(
  args: readonly string[],
  loadHost: () => TofuHost = hostOfThisProcess,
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

function parseArguments(args: readonly string[]): Invocation | undefined {
  const [first, configuration, ...rest] = args
  if (configuration === undefined || !CONFIGURATION_PATH.test(configuration)) {
    return undefined
  }
  if (first === 'run') {
    const [subcommand, ...passed] = rest
    return subcommand === undefined
      ? undefined
      : { kind: 'pass-through', configuration, subcommand, args: passed }
  }
  return first !== undefined && ACTIONS.includes(first) && rest.length === 0
    ? { kind: 'action', action: first, configuration }
    : undefined
}

function runTofu(
  invocation: Invocation,
  host: TofuHost,
  terminal: Terminal,
): number {
  const { configuration } = invocation
  const target = resolveTargetEnvironment(host)
  if (target.status === 'unavailable') {
    terminal.err(target.problem)
    return 1
  }

  if (host.read(`${configuration}/versions.tf`) === undefined) {
    terminal.err(`${configuration} isn't an OpenTofu configuration.`)
    return 1
  }

  const liveConfig = loadLiveConfig(target.name, host.read)
  if (liveConfig.status === 'unavailable') {
    terminal.err(liveConfig.problem)
    return 1
  }

  const loaded = workstationEnvironment(configuration, target.name, host)
  if (typeof loaded === 'string') {
    terminal.err(loaded)
    return 1
  }
  const environment = {
    ...loaded,
    ...liveVariables(target.name, liveConfig.values),
  }

  const tfvars = `${target.name}.tfvars`
  const variables =
    host.read(`${configuration}/${tfvars}`) === undefined
      ? []
      : [`-var-file=${tfvars}`]
  const tofu = (
    subcommand: string,
    ...flags: readonly string[]
  ): readonly string[] => [
    'tofu',
    `-chdir=${configuration}`,
    subcommand,
    ...(COMMANDS_THAT_TAKE_VARIABLES.includes(subcommand) ? variables : []),
    ...flags,
  ]

  if (invocation.kind === 'pass-through') {
    // To stderr, so that `$(just tofu ...)` captures only what OpenTofu prints.
    terminal.err(`==> ${configuration} in ${target.name}`)
    return host.run(
      tofu(invocation.subcommand, ...invocation.args),
      environment,
    )
  }

  terminal.out(`==> ${invocation.action} ${configuration} in ${target.name}`)
  // -reconfigure points this checkout's copy of the configuration at the selected
  // environment's bucket. Without it, OpenTofu refuses to run after a switch, since
  // the bucket differs from the last one. It moves no state, unlike -migrate-state.
  const initialized = host.run(
    tofu('init', '-input=false', '-reconfigure'),
    environment,
  )
  if (initialized !== 0) {
    return initialized
  }
  return host.run(
    tofu(
      invocation.action,
      ...(host.isContinuousIntegration ? ['-input=false'] : []),
    ),
    environment,
  )
}

// A configuration ignores any of these that it doesn't declare.
function liveVariables(
  environment: string,
  { stateBucket, awsAccountId, region, baseDomain }: LiveConfig,
): Record<string, string> {
  return {
    TF_VAR_environment: environment,
    TF_VAR_state_bucket: stateBucket,
    TF_VAR_aws_account_id: awsAccountId,
    TF_VAR_region: region,
    TF_VAR_base_domain: baseDomain,
  }
}

// Returns the variables, or says what's missing. CI signs in as a role, rather
// than through a profile, and has none of these files.
function workstationEnvironment(
  configuration: string,
  environment: string,
  host: TofuHost,
): Record<string, string> | string {
  if (host.isContinuousIntegration) {
    return {}
  }

  const config = loadWorkstationConfig(environment, host.read)
  if (config.status === 'unavailable') {
    return config.problem
  }

  const encryptedFiles = [
    workstationSecretsPath(environment),
    ...(CONFIGURATIONS_WITH_OBFUSCATED_VALUES.includes(configuration)
      ? [liveObfuscatedPath(environment)]
      : []),
  ]
  const missing = encryptedFiles.find((path) => host.read(path) === undefined)
  if (missing !== undefined) {
    return `${missing} doesn't exist. See Secrets, in CONTRIBUTING.md.`
  }

  return {
    AWS_PROFILE: config.values.awsProfile,
    ...(Object.assign(
      {},
      ...encryptedFiles.map((path) => host.decrypt(path)),
    ) as Record<string, string>),
  }
}

function hostOfThisProcess(): TofuHost {
  return {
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
