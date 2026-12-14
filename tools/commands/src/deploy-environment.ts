/**
 * The deploy environment that commands act on, and the commands that show and
 * select it. It's the DEPLOY_ENV environment variable, or else that line in the
 * git-ignored .env file, since a command can't change the variables of the shell
 * that ran it. It names a folder in envs/, which holds what the environment needs.
 * See Deploy environments, in docs/engineering/how-tos/deploying.md.
 *
 * None is selected until `mise select-deploy-env` selects one, since only deploying
 * needs one. CI has no .env file, so there it comes only from DEPLOY_ENV.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 *
 * Usage, from anywhere in the repository:
 *
 *     mise show-deploy-env
 *     mise select-deploy-env dev
 */

import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  knownEnvironments,
  loadWorkstationConfig,
  missingEnvironmentProblem,
  type ReadFile,
  readRepositoryFile,
  reportShellAwsProfile,
} from './environment-files.ts'
import {
  type Ask,
  hostTerminal,
  isContinuousIntegration,
  type Terminal,
} from './workstation.ts'

/** Where the selection lasts, across shells. Nx also loads this file. */
export const SELECTION_FILE = '.env'

const USAGE = `Usage: deploy-environment show
       deploy-environment select <name>

Shows the deploy environment, or selects it, in ${SELECTION_FILE}.`

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

const SELECTION_LINE = /^(?:export\s+)?DEPLOY_ENV=(.*)$/m

// Also keeps the name safe to put in a path.
const ENVIRONMENT_NAME = /^[a-z][a-z0-9]*$/

// Says how to select an environment, for a command that needs one. Selecting one
// creates the file, if it's missing, as in a fresh clone.
const NO_SELECTION = `No deploy environment is selected in ${SELECTION_FILE}. Select one with: mise select-deploy-env <name>, such as dev.`

export type DeployEnvironment =
  | {
      readonly status: 'selected'
      readonly name: string
      readonly isFromDeployEnv: boolean
    }
  | { readonly status: 'unavailable'; readonly problem: string }

/** What decides the deploy environment, which tests can replace. */
export interface DeployEnvironmentInputs {
  readonly deployEnv: string | undefined
  readonly isContinuousIntegration: boolean
  readonly knownEnvironments: readonly string[]
  readonly read: ReadFile
}

/** Returns the selected deploy environment, or what's wrong with the selection. */
export function resolveDeployEnvironment(
  inputs: DeployEnvironmentInputs,
): DeployEnvironment {
  const selection = findSelection(inputs)
  if (selection !== undefined) {
    return selected(
      selection.name,
      selection.isFromDeployEnv,
      inputs.knownEnvironments,
    )
  }
  return unavailable(
    inputs.isContinuousIntegration
      ? 'In CI, DEPLOY_ENV must name the environment, such as dev.'
      : NO_SELECTION,
  )
}

/**
 * Whether anything selects a deploy environment, even one that doesn't exist. For
 * a command that's also for those who don't deploy, who need to select none.
 */
export function isDeployEnvironmentSelected(
  inputs: Omit<DeployEnvironmentInputs, 'knownEnvironments'>,
): boolean {
  return findSelection(inputs) !== undefined
}

/**
 * Asks the contributor to confirm the deploy environment that a command is about
 * to change, by typing its name, as the dev-commands standard requires of every
 * command that changes a deployed instance or its configuration. Commands skip
 * this in CI, where no one can answer. Returns whether they confirmed it.
 *
 * @example
 *   confirmDeployEnvironment('dev', 'This applies infra/dns', ask, terminal)
 *   // asks: "This applies infra/dns in the dev deploy environment. Type dev to continue: "
 */
export function confirmDeployEnvironment(
  name: string,
  change: string,
  ask: Ask,
  terminal: Terminal,
): boolean {
  const answer = ask(
    `${change} in the ${name} deploy environment. Type ${name} to continue: `,
  )
  if (answer?.trim() === name) {
    return true
  }
  terminal.err(`Cancelled, so nothing changed in ${name}.`)
  return false
}

/** What selecting an environment touches, which tests can replace. */
export interface DeployEnvironmentHost extends DeployEnvironmentInputs {
  readonly shellAwsProfile: string | undefined
  writeSelectionFile(contents: string): void
}

/** Runs a command, and returns the process's exit code. */
export function main(
  args: readonly string[],
  loadHost: () => DeployEnvironmentHost = hostOfThisProcess,
  terminal: Terminal = hostTerminal,
): number {
  const [command, name, ...rest] = args
  if (command === '--help') {
    terminal.out(USAGE)
    return 0
  }
  if (command === 'show' && name === undefined) {
    return show(loadHost(), terminal)
  }
  if (command === 'select' && name !== undefined && rest.length === 0) {
    return select(name, loadHost(), terminal)
  }
  terminal.err(USAGE)
  return 2
}

function show(host: DeployEnvironmentHost, terminal: Terminal): number {
  const target = resolveDeployEnvironment(host)
  if (target.status === 'unavailable') {
    terminal.err(target.problem)
    return 1
  }
  terminal.out(
    target.isFromDeployEnv
      ? `${target.name} (from the DEPLOY_ENV variable)`
      : `${target.name} (from ${SELECTION_FILE})`,
  )
  return 0
}

function select(
  name: string,
  host: DeployEnvironmentHost,
  terminal: Terminal,
): number {
  const missing = missingEnvironmentProblem(name, host.knownEnvironments)
  if (missing !== undefined) {
    terminal.err(missing)
    return 1
  }

  write(name, host)
  terminal.out(`==> The deploy environment is now ${name}`)

  const deployEnv = host.deployEnv ?? ''
  if (deployEnv !== '' && deployEnv !== name) {
    terminal.err(
      `Warning: The DEPLOY_ENV variable is set, so commands in this shell still act on ${deployEnv}.`,
    )
    return 0
  }

  // A contributor with no config for the environment doesn't deploy to it.
  const config = loadWorkstationConfig(name, host.read)
  if (config.status === 'loaded') {
    reportShellAwsProfile(
      host.shellAwsProfile,
      config.values.awsProfile,
      terminal,
    )
  }
  return 0
}

// Keeps anything else that a contributor has put in the file.
function write(name: string, host: DeployEnvironmentHost): void {
  const existing = host.read(SELECTION_FILE) ?? ''
  const line = `DEPLOY_ENV=${name}`
  if (SELECTION_LINE.test(existing)) {
    host.writeSelectionFile(existing.replace(SELECTION_LINE, line))
    return
  }
  const separator = existing === '' || existing.endsWith('\n') ? '' : '\n'
  host.writeSelectionFile(`${existing}${separator}${line}\n`)
}

function findSelection({
  deployEnv,
  isContinuousIntegration,
  read,
}: Omit<DeployEnvironmentInputs, 'knownEnvironments'>):
  { readonly name: string; readonly isFromDeployEnv: boolean } | undefined {
  if (deployEnv !== undefined && deployEnv !== '') {
    return { name: deployEnv, isFromDeployEnv: true }
  }
  if (isContinuousIntegration) {
    return undefined
  }
  const name = selectionIn(read(SELECTION_FILE) ?? '')
  return name === undefined ? undefined : { name, isFromDeployEnv: false }
}

function selectionIn(text: string): string | undefined {
  const value = SELECTION_LINE.exec(text)?.[1]
    ?.trim()
    .replace(/^(['"])(.*)\1$/, '$2')
  return value === undefined || value === '' ? undefined : value
}

function selected(
  name: string,
  isFromDeployEnv: boolean,
  known: readonly string[],
): DeployEnvironment {
  if (!ENVIRONMENT_NAME.test(name)) {
    return unavailable(
      `The deploy environment's name must be lowercase letters and digits, starting with a letter, such as dev, and not ${JSON.stringify(name)}.`,
    )
  }
  const missing = missingEnvironmentProblem(name, known)
  return missing === undefined
    ? { status: 'selected', name, isFromDeployEnv }
    : unavailable(missing)
}

function unavailable(problem: string): {
  status: 'unavailable'
  problem: string
} {
  return { status: 'unavailable', problem }
}

function hostOfThisProcess(): DeployEnvironmentHost {
  return {
    deployEnv: process.env['DEPLOY_ENV'],
    isContinuousIntegration: isContinuousIntegration(),
    knownEnvironments: knownEnvironments(),
    read: readRepositoryFile,
    shellAwsProfile: process.env['AWS_PROFILE'],
    writeSelectionFile: (contents) => {
      writeFileSync(`${REPOSITORY_ROOT}${SELECTION_FILE}`, contents)
    },
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
