/**
 * The files that configure each deployment environment, in its folder in envs/.
 * See Deploy environments, and Secrets, in docs/engineering/how-tos/deploying.md.
 *
 * This runs before any packages are installed, so it imports only Node's
 * built-in modules. That's why it has its own YAML reader, for the little of YAML
 * that these files use. A file that needs more fails, naming its line, rather
 * than being misread, so widen the reader then.
 */

import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { type JsonObject, validate } from './json-schema.ts'
import type { Terminal } from './workstation.ts'

const ENVS_FOLDER = 'envs'

/** Only shows what a folder holds, so it can't be selected. */
export const TEMPLATE_ENVIRONMENT = 'example'

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

// A plain value can't start with what would make it another kind of YAML node.
const PLAIN_VALUE = /^[^\s[\]{}&*!|>%@`'"#,?-][^#]*$/
const ENTRY = /^([A-Za-z_][A-Za-z0-9_]*):[ \t]+(.+?)[ \t]*$/

const WORKSTATION_CONFIG_SCHEMA: JsonObject = {
  type: 'object',
  additionalProperties: false,
  required: ['awsProfile'],
  properties: { awsProfile: { type: 'string' } },
}

const LIVE_CONFIG_SCHEMA: JsonObject = {
  type: 'object',
  additionalProperties: false,
  required: ['stateBucket', 'awsAccountId', 'region', 'baseDomain'],
  properties: {
    stateBucket: { type: 'string' },
    awsAccountId: { type: 'string' },
    region: { type: 'string' },
    baseDomain: { type: 'string' },
  },
}

/** Each operator's own settings. Git ignores it. */
export function workstationConfigPath(environment: string): string {
  return `${ENVS_FOLDER}/${environment}/workstation-config.yaml`
}

/** Each operator's own secrets, encrypted with SOPS. Git ignores it. */
export function workstationSecretsPath(environment: string): string {
  return `${ENVS_FOLDER}/${environment}/workstation-secrets.enc.yaml`
}

/** Settings that aren't secret. It's checked in. */
export function liveConfigPath(environment: string): string {
  return `${ENVS_FOLDER}/${environment}/live-config.yaml`
}

/** What isn't secret, but shouldn't be readable at a glance. It's checked in. */
export function liveObfuscatedPath(environment: string): string {
  return `${ENVS_FOLDER}/${environment}/live-obfuscated.enc.yaml`
}

/** Says why a name isn't an environment, or returns undefined if it is one. */
export function missingEnvironmentProblem(
  name: string,
  known: readonly string[],
): string | undefined {
  if (known.includes(name)) {
    return undefined
  }
  const choices = `These exist: ${known.join(', ')}.`
  return name === TEMPLATE_ENVIRONMENT
    ? `${ENVS_FOLDER}/${name} only shows what an environment's folder holds, so it can't be selected. ${choices}`
    : `There's no ${ENVS_FOLDER}/${name} folder. ${choices}`
}

/** Each folder in envs/, other than the template. */
export function knownEnvironments(root: string = REPOSITORY_ROOT): string[] {
  return readdirSync(`${root}${ENVS_FOLDER}`, { withFileTypes: true })
    .filter(
      (entry) => entry.isDirectory() && entry.name !== TEMPLATE_ENVIRONMENT,
    )
    .map((entry) => entry.name)
    .sort()
}

/** Returns a file's contents, or undefined if there's no such file. */
export type ReadFile = (path: string) => string | undefined

export function readRepositoryFile(path: string): string | undefined {
  try {
    return readFileSync(`${REPOSITORY_ROOT}${path}`, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined
    }
    throw error
  }
}

/** The settings that apply to every OpenTofu configuration in an environment. */
export interface LiveConfig {
  readonly stateBucket: string
  readonly awsAccountId: string
  readonly region: string
  readonly baseDomain: string
}

export type Loaded<T> =
  | { readonly status: 'loaded'; readonly values: T }
  | { readonly status: 'unavailable'; readonly problem: string }

export function loadWorkstationConfig(
  environment: string,
  read: ReadFile = readRepositoryFile,
): Loaded<{ readonly awsProfile: string }> {
  const path = workstationConfigPath(environment)
  return load(
    path,
    WORKSTATION_CONFIG_SCHEMA,
    read,
    `Create it from ${workstationConfigPath(TEMPLATE_ENVIRONMENT)}.`,
  )
}

/**
 * Says how to set AWS_PROFILE, unless the shell already has the right one. This
 * only matters to AWS CLI commands that a contributor runs directly, since the
 * repository's own commands find the profile themselves, and ignore the variable.
 */
export function reportShellAwsProfile(
  shellAwsProfile: string | undefined,
  awsProfile: string,
  terminal: Terminal,
): void {
  if (shellAwsProfile === undefined || shellAwsProfile === '') {
    terminal.out(
      `==> To run AWS CLI commands yourself: mise aws <command>, or export AWS_PROFILE=${awsProfile}`,
    )
  } else if (shellAwsProfile !== awsProfile) {
    terminal.err(
      `Warning: Your shell's AWS_PROFILE is ${shellAwsProfile}, rather than ${awsProfile}, so AWS CLI commands you run directly use that profile. To change it: export AWS_PROFILE=${awsProfile}`,
    )
  }
}

export function loadLiveConfig(
  environment: string,
  read: ReadFile = readRepositoryFile,
): Loaded<LiveConfig> {
  const path = liveConfigPath(environment)
  return load(
    path,
    LIVE_CONFIG_SCHEMA,
    read,
    `Create it from ${liveConfigPath(TEMPLATE_ENVIRONMENT)}.`,
  )
}

function load<T>(
  path: string,
  schema: JsonObject,
  read: ReadFile,
  fix: string,
): Loaded<T> {
  const text = read(path)
  if (text === undefined) {
    return { status: 'unavailable', problem: `${path} doesn't exist. ${fix}` }
  }

  let values: JsonObject
  try {
    values = parseFlatYaml(text)
  } catch (error) {
    return {
      status: 'unavailable',
      problem: `${path} can't be read: ${(error as Error).message}`,
    }
  }

  const issues = validate(values, schema)
  return issues.length === 0
    ? { status: 'loaded', values: values as T }
    : { status: 'unavailable', problem: `${path}: ${issues.join('; ')}` }
}

/**
 * Reads a YAML mapping of keys to strings, with comments. Every value is a string,
 * whatever it looks like, which is what YAML's own type guessing gets wrong for
 * a value such as an account ID that starts with a zero.
 */
export function parseFlatYaml(text: string): Record<string, string> {
  const values = new Map<string, string>()
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#')) {
      continue
    }

    const entry = ENTRY.exec(line)
    const key = entry?.[1]
    const value = entry?.[2]
    if (key === undefined || value === undefined) {
      throw new Error(`line ${String(index + 1)} isn't a "key: value" pair`)
    }
    if (values.has(key)) {
      throw new Error(`line ${String(index + 1)} repeats ${key}`)
    }
    values.set(key, parseValue(value, index + 1))
  }
  return Object.fromEntries(values)
}

function parseValue(value: string, lineNumber: number): string {
  const quote = value.startsWith('"') || value.startsWith("'") ? value[0] : ''
  if (quote !== '' && value.length >= 2 && value.endsWith(quote ?? '')) {
    const inner = value.slice(1, -1)
    if (quote === "'" && !/(^|[^'])'('')*([^']|$)/.test(inner)) {
      return inner.replaceAll("''", "'")
    }
    if (quote === '"' && !/["\\]/.test(inner)) {
      return inner
    }
  }

  // Text after " #" is a comment. Only a plain value can have one here.
  const plain = value.replace(/[ \t]+#.*$/, '')
  if (!PLAIN_VALUE.test(plain)) {
    throw new Error(`line ${String(lineNumber)} has an unsupported value`)
  }
  return plain
}
