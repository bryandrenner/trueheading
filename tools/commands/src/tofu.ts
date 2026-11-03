/**
 * Runs OpenTofu on one configuration, against the target environment. It always
 * initializes first, and always passes the environment's variables, since each
 * configuration's backend names the state bucket from them.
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
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { readLocalConfig } from './local-config.ts'
import { secretsFilePath } from './ops-check.ts'
import { resolveTargetEnvironment } from './target-environment.ts'
import {
  CommandFailedError,
  hostTerminal,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: tofu <plan|apply|destroy> <configuration> [--secrets]

Runs OpenTofu on a configuration, such as infra/dns, against the target environment.

  --secrets  run it with the environment's secrets file, through SOPS`

const ACTIONS: readonly string[] = ['plan', 'apply', 'destroy']

// Also keeps the path safe to put in the command that SOPS runs.
const CONFIGURATION_PATH = /^[a-z][a-z0-9/_-]*$/

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

/** What this reads from, and runs on, the host, which tests can replace. */
export interface TofuHost {
  readonly localConfig: ReturnType<typeof readLocalConfig>
  readonly deployEnv: string | undefined
  readonly isContinuousIntegration: boolean
  hasFile(path: string): boolean
  /** Leaves the command on the terminal, and returns its exit code. */
  run(command: readonly string[], awsProfile: string | undefined): number
}

interface Invocation {
  readonly action: string
  readonly configuration: string
  readonly secrets: boolean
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
  return { action, configuration, secrets: values.secrets }
}

function runTofu(
  { action, configuration, secrets }: Invocation,
  host: TofuHost,
  terminal: Terminal,
): number {
  const target = resolveTargetEnvironment(host)
  if (target.status === 'unavailable') {
    terminal.err(target.problem)
    return 1
  }

  const variables = `${target.name}.tfvars`
  if (!host.hasFile(`${configuration}/${variables}`)) {
    terminal.err(`${configuration} has no ${variables}.`)
    return 1
  }
  const secretsFile = secretsFilePath(target.name)
  if (secrets && !host.hasFile(secretsFile)) {
    terminal.err(
      `${secretsFile} doesn't exist. See Secrets, in CONTRIBUTING.md.`,
    )
    return 1
  }

  const tofu = (subcommand: string, ...flags: readonly string[]): string[] => {
    const command = [
      'tofu',
      `-chdir=${configuration}`,
      subcommand,
      ...flags,
      `-var-file=${variables}`,
    ]
    // SOPS runs the command through a shell. Every part here is checked above.
    return secrets
      ? ['sops', 'exec-env', secretsFile, command.join(' ')]
      : command
  }

  terminal.out(`==> ${action} ${configuration} in ${target.name}`)
  const initialized = host.run(tofu('init', '-input=false'), target.awsProfile)
  if (initialized !== 0) {
    return initialized
  }
  return host.run(
    tofu(action, ...(host.isContinuousIntegration ? ['-input=false'] : [])),
    target.awsProfile,
  )
}

function hostOfThisProcess(): TofuHost {
  return {
    localConfig: readLocalConfig(),
    deployEnv: process.env['DEPLOY_ENV'],
    isContinuousIntegration: (process.env['CI'] ?? '') !== '',
    hasFile: (path) => existsSync(`${REPOSITORY_ROOT}${path}`),
    run: (command, awsProfile) => {
      const [file, ...args] = command
      const result = spawnSync(file ?? '', args, {
        cwd: REPOSITORY_ROOT,
        env:
          awsProfile === undefined
            ? process.env
            : { ...process.env, AWS_PROFILE: awsProfile },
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

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
