/**
 * The environment that ops targets act on, and the commands that show and select
 * it. It's the `environment` field of the `ops` section in the local
 * configuration, which DEPLOY_ENV overrides. See Target environment, in
 * CONTRIBUTING.md.
 *
 * CI has no local configuration, so there it comes only from DEPLOY_ENV.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules.
 *
 * Usage, from anywhere in the repository:
 *
 *     just env-show
 *     just env-switch dev
 */

import { globSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isJsonObject, type JsonObject } from './json-schema.ts'
import {
  type LocalConfig,
  OVERRIDES_PATH,
  readLocalConfig,
  RepositoryLocalConfigFiles,
} from './local-config.ts'
import { hostTerminal, type Terminal } from './workstation.ts'

const USAGE = `Usage: target-environment show
       target-environment switch <name>

Shows the target environment, or selects it, in ${OVERRIDES_PATH}.`

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

// Also keeps the name safe to put in the commands that SOPS runs.
const ENVIRONMENT_NAME = /^[a-z][a-z0-9]*$/

/** Says which section to add, for a contributor who needs one to deploy. */
export const ADD_OPS_SECTION = `Add an ops section to ${OVERRIDES_PATH}, such as:

  "ops": { "awsProfile": "b2c-starter-dev", "environment": "dev" }

See Target environment, in CONTRIBUTING.md.`

export type TargetEnvironment =
  | {
      readonly status: 'selected'
      readonly name: string
      /** Undefined in CI, which signs in as a role instead. */
      readonly awsProfile: string | undefined
      readonly overriddenByDeployEnv: boolean
    }
  | { readonly status: 'unavailable'; readonly problem: string }

/** What decides the target environment, which tests can replace. */
export interface TargetEnvironmentInputs {
  readonly localConfig: LocalConfig
  readonly deployEnv: string | undefined
  readonly isContinuousIntegration: boolean
}

export function resolveTargetEnvironment({
  localConfig,
  deployEnv,
  isContinuousIntegration,
}: TargetEnvironmentInputs): TargetEnvironment {
  const override = deployEnv === '' ? undefined : deployEnv
  if (isContinuousIntegration) {
    return override === undefined
      ? unavailable('In CI, DEPLOY_ENV must name the environment, such as dev.')
      : selected(override, undefined, true)
  }

  const ops = opsSectionOf(localConfig)
  if (ops.status === 'unavailable') {
    return ops
  }
  return selected(
    override ?? ops.environment,
    ops.awsProfile,
    override !== undefined,
  )
}

/** The files that selecting an environment reads and writes. */
export interface TargetEnvironmentFiles {
  readLocalConfig(): LocalConfig
  /** Only called once the local configuration is known to be valid. */
  readOverrides(): JsonObject
  writeOverrides(contents: string): void
  /** The environments that have variables for at least one configuration. */
  knownEnvironments(): readonly string[]
}

/** Runs a command, and returns the process's exit code. */
export function main(
  args: readonly string[],
  files: TargetEnvironmentFiles = new RepositoryTargetEnvironmentFiles(),
  environmentVariables: NodeJS.ProcessEnv = process.env,
  terminal: Terminal = hostTerminal,
): number {
  const [command, name, ...rest] = args
  if (command === '--help') {
    terminal.out(USAGE)
    return 0
  }
  if (command === 'show' && name === undefined) {
    return show(files, environmentVariables, terminal)
  }
  if (command === 'switch' && name !== undefined && rest.length === 0) {
    return switchTo(name, files, environmentVariables, terminal)
  }
  terminal.err(USAGE)
  return 2
}

export class RepositoryTargetEnvironmentFiles implements TargetEnvironmentFiles {
  readLocalConfig(): LocalConfig {
    return readLocalConfig()
  }

  readOverrides(): JsonObject {
    const parsed: unknown = JSON.parse(
      new RepositoryLocalConfigFiles().readOverrides() ?? '{}',
    )
    return isJsonObject(parsed) ? parsed : {}
  }

  writeOverrides(contents: string): void {
    writeFileSync(`${REPOSITORY_ROOT}${OVERRIDES_PATH}`, contents)
  }

  knownEnvironments(): readonly string[] {
    const names = globSync('infra/*/*.tfvars', { cwd: REPOSITORY_ROOT }).map(
      (path) => basename(path, '.tfvars'),
    )
    return [...new Set(names)].sort()
  }
}

function show(
  files: TargetEnvironmentFiles,
  environmentVariables: NodeJS.ProcessEnv,
  terminal: Terminal,
): number {
  const target = resolveTargetEnvironment({
    localConfig: files.readLocalConfig(),
    deployEnv: environmentVariables['DEPLOY_ENV'],
    isContinuousIntegration: (environmentVariables['CI'] ?? '') !== '',
  })
  if (target.status === 'unavailable') {
    terminal.err(target.problem)
    return 1
  }
  terminal.out(
    target.overriddenByDeployEnv
      ? `${target.name} (from DEPLOY_ENV)`
      : `${target.name} (from ${OVERRIDES_PATH})`,
  )
  return 0
}

function switchTo(
  name: string,
  files: TargetEnvironmentFiles,
  environmentVariables: NodeJS.ProcessEnv,
  terminal: Terminal,
): number {
  const known = files.knownEnvironments()
  if (!known.includes(name)) {
    terminal.err(
      `There's no environment named ${name}. These exist: ${known.join(', ')}.`,
    )
    return 1
  }

  const ops = opsSectionOf(files.readLocalConfig())
  if (ops.status === 'unavailable') {
    terminal.err(ops.problem)
    return 1
  }

  const overrides = files.readOverrides()
  files.writeOverrides(
    `${JSON.stringify(withEnvironment(overrides, name), null, 2)}\n`,
  )
  terminal.out(`==> The target environment is now ${name}`)

  const deployEnv = environmentVariables['DEPLOY_ENV'] ?? ''
  if (deployEnv !== '' && deployEnv !== name) {
    terminal.err(
      `Warning: DEPLOY_ENV is set, so ops targets still act on ${deployEnv}.`,
    )
  }
  return 0
}

// Spreading keeps each key where it is, so that only the field's value changes.
function withEnvironment(overrides: JsonObject, name: string): JsonObject {
  const ops = overrides['ops']
  return {
    ...overrides,
    ops: { ...(isJsonObject(ops) ? ops : {}), environment: name },
  }
}

function opsSectionOf(
  localConfig: LocalConfig,
):
  | { status: 'present'; awsProfile: string; environment: string }
  | { status: 'unavailable'; problem: string } {
  switch (localConfig.status) {
    case 'missing':
      return unavailable(
        `${OVERRIDES_PATH} doesn't exist. Create it with: just repo-wire. Then add its ops section.`,
      )
    case 'invalid':
      return unavailable(
        `The local configuration is invalid: ${localConfig.issues.join('; ')}. Correct ${OVERRIDES_PATH}.`,
      )
    case 'valid': {
      // The schema requires these fields whenever the section is present.
      const ops = localConfig.settings['ops'] as
        { awsProfile: string; environment: string } | undefined
      return ops === undefined
        ? unavailable(ADD_OPS_SECTION)
        : { status: 'present', ...ops }
    }
  }
}

function selected(
  name: string,
  awsProfile: string | undefined,
  overriddenByDeployEnv: boolean,
): TargetEnvironment {
  return ENVIRONMENT_NAME.test(name)
    ? { status: 'selected', name, awsProfile, overriddenByDeployEnv }
    : unavailable(
        `The environment's name must be lowercase letters and digits, starting with a letter, such as dev, and not ${JSON.stringify(name)}.`,
      )
}

function unavailable(problem: string): {
  status: 'unavailable'
  problem: string
} {
  return { status: 'unavailable', problem }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
