/**
 * Rolls out HEAD's image of a deployable to its service in an environment, and
 * waits until the service is stable. The `roll-out` Nx target runs it, after
 * pushing the image. See CONTRIBUTING.md.
 *
 * OpenTofu owns each task definition's shape (see the deployable's infra/ folder,
 * such as apps/public-website/infra). A rollout registers a copy of the family's
 * latest revision, with only the deployable's container image changed, and points
 * the service at it. If the service already runs exactly that, it registers and
 * changes nothing, so running it again for the same commit only waits and checks.
 *
 * If the rollout's tasks keep failing, ECS rolls the service back to the last
 * version that completed, which keeps serving, and this fails.
 *
 * On a workstation, it uses the AWS profile in the environment's
 * workstation-config.yaml, and fails without one, rather than falling back on
 * whichever credentials the shell has, which could be another account's. CI signs
 * in as a role, and has no such file, so there it uses the process's credentials.
 *
 * Usage, from anywhere in the repository:
 *
 *     npx nx roll-out public-website --environment=dev
 */

import { spawnSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'
import {
  loadWorkstationConfig,
  type ReadFile,
  readRepositoryFile,
} from './environment-files.ts'
import { isJsonObject, type JsonObject } from './json-schema.ts'
import {
  CommandFailedError,
  HostWorkstation,
  hostTerminal,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: roll-out <deployable> <environment>

Rolls out HEAD's image of the deployable to its service in the environment, and
waits until the service is stable.`

const DEPLOYABLE_NAME = /^[a-z][a-z0-9-]*$/

const ENVIRONMENT_NAME = /^[a-z][a-z0-9]*$/

const PROJECT = 'b2c-starter'

const TIMEOUT_SECONDS = 900

const POLL_INTERVAL_SECONDS = 15

const LATEST_EVENTS = 10

// The fields that describe-task-definition returns, but register-task-definition
// doesn't accept.
const READ_ONLY_FIELDS: readonly string[] = [
  'taskDefinitionArn',
  'revision',
  'status',
  'requiresAttributes',
  'compatibilities',
  'registeredAt',
  'registeredBy',
  'deregisteredAt',
]

/** What decides the AWS credentials, which tests can replace. */
export interface RollOutInputs {
  readonly isContinuousIntegration: boolean
  readonly read: ReadFile
}

/** What this runs and waits on, which tests can replace. */
export interface RollOutHost {
  headCommit(): string
  /** Runs the AWS CLI, and returns the JSON that it printed. */
  aws(...args: readonly string[]): unknown
  /** The time, in milliseconds. */
  now(): number
  sleep(milliseconds: number): void
}

interface Rollout {
  readonly deployable: string
  readonly environment: string
  // Named as infra/platform and the deployable's infra/ folder name them.
  readonly cluster: string
  readonly service: string
}

interface ServiceState {
  readonly taskDefinition: string
  readonly primaryTaskDefinition: string | undefined
  readonly rolloutState: string | undefined
  readonly deploymentCount: number
  readonly runningCount: number
  readonly desiredCount: number
  readonly latestEvents: readonly string[]
}

/** Rolls out the deployable, and returns the process's exit code. */
export function main(
  args: readonly string[],
  loadInputs: () => RollOutInputs = hostInputs,
  hostAs: (awsProfile: string | undefined) => RollOutHost = hostOfThisProcess,
  terminal: Terminal = hostTerminal,
): number {
  if (args[0] === '--help') {
    terminal.out(USAGE)
    return 0
  }

  const [deployable, environment, ...rest] = args
  if (
    deployable === undefined ||
    environment === undefined ||
    rest.length > 0
  ) {
    terminal.err(USAGE)
    return 2
  }
  if (!DEPLOYABLE_NAME.test(deployable)) {
    terminal.err(
      "The deployable's name must be its Nx project's name, such as public-website.",
    )
    return 2
  }
  // Also catches the target's placeholder, which Nx leaves as it is when the
  // command has no --environment.
  if (!ENVIRONMENT_NAME.test(environment)) {
    terminal.err(
      "The environment's name must be lowercase letters and digits, starting with a letter, such as dev.",
    )
    return 2
  }

  const inputs = loadInputs()
  const config = inputs.isContinuousIntegration
    ? undefined
    : loadWorkstationConfig(environment, inputs.read)
  if (config?.status === 'unavailable') {
    terminal.err(config.problem)
    return 1
  }

  const cluster = `${PROJECT}-${environment}`
  const rollout = {
    deployable,
    environment,
    cluster,
    service: `${cluster}-${deployable}`,
  }

  try {
    return rollOut(rollout, hostAs(config?.values.awsProfile), terminal)
  } catch (error) {
    if (error instanceof CommandFailedError) {
      terminal.err(error.message)
      return 1
    }
    throw error
  }
}

function rollOut(
  rollout: Rollout,
  host: RollOutHost,
  terminal: Terminal,
): number {
  const { deployable, cluster, service } = rollout
  const image = `${repositoryUri(deployable, host)}:${host.headCommit()}`

  const running = describeService(rollout, host)
  if (running === undefined) {
    terminal.err(
      `There's no service ${service} in the cluster ${cluster}. Apply apps/${deployable}/infra first (see docs/infrastructure.md).`,
    )
    return 1
  }

  // The family's name is the service's.
  const wanted = withImage(
    registrable(taskDefinition(service, host)),
    deployable,
    image,
  )
  if (wanted === undefined) {
    terminal.err(
      `The task definition needs exactly one container named ${deployable}.`,
    )
    return 1
  }
  const current = registrable(taskDefinition(running.taskDefinition, host))

  // Ignores the order of each object's keys, which doesn't change what runs.
  if (isDeepStrictEqual(wanted, current)) {
    terminal.out(`==> ${service} already runs ${image}`)
    return waitUntilStable(rollout, running.taskDefinition, host, terminal)
  }

  terminal.out(`==> Registering a task definition for ${image}`)
  const target = register(wanted, rollout, host)
  terminal.out(`==> Rolling out ${target} to ${service}`)
  host.aws(
    'ecs',
    'update-service',
    '--cluster',
    cluster,
    '--service',
    service,
    '--task-definition',
    target,
  )
  return waitUntilStable(rollout, target, host, terminal)
}

// Polls until the rollout of the task definition completes, and the previous
// version's tasks are gone. Fails as soon as the rollout fails, or the service
// turns to another task definition, such as by rolling back.
function waitUntilStable(
  rollout: Rollout,
  target: string,
  host: RollOutHost,
  terminal: Terminal,
): number {
  const { service } = rollout
  const deadline = host.now() + TIMEOUT_SECONDS * 1000

  terminal.out(`==> Waiting until ${service} is stable`)
  for (;;) {
    const state = describeService(rollout, host)
    if (state === undefined) {
      terminal.err(`${service} no longer exists.`)
      return 1
    }

    const failure = rolloutFailure(state, service, target)
    if (failure !== undefined) {
      return failWithEvents(state, service, failure, terminal)
    }
    if (isStable(state)) {
      terminal.out(
        `==> ${service} is stable, with ${tasksRunning(state)} tasks running ${target}`,
      )
      return 0
    }
    if (host.now() >= deadline) {
      return failWithEvents(
        state,
        service,
        `${service} wasn't stable within ${String(TIMEOUT_SECONDS)} seconds.`,
        terminal,
      )
    }

    terminal.out(
      `    ${state.rolloutState ?? 'UNKNOWN'}: ${tasksRunning(state)} tasks running, ${String(state.deploymentCount)} deployments`,
    )
    host.sleep(POLL_INTERVAL_SECONDS * 1000)
  }
}

function tasksRunning({ runningCount, desiredCount }: ServiceState): string {
  return `${String(runningCount)} of ${String(desiredCount)}`
}

function rolloutFailure(
  state: ServiceState,
  service: string,
  target: string,
): string | undefined {
  if (state.primaryTaskDefinition !== target) {
    return `The rollout failed, and ${service} rolled back to ${state.primaryTaskDefinition ?? 'no task definition'}.`
  }
  return state.rolloutState === 'FAILED'
    ? `The rollout of ${target} failed.`
    : undefined
}

function isStable(state: ServiceState): boolean {
  return (
    state.rolloutState === 'COMPLETED' &&
    state.deploymentCount === 1 &&
    state.runningCount === state.desiredCount
  )
}

// The latest events say why tasks failed to start or were found unhealthy.
function failWithEvents(
  state: ServiceState,
  service: string,
  message: string,
  terminal: Terminal,
): number {
  terminal.err(`==> ${service}'s latest events:`)
  for (const event of state.latestEvents) {
    terminal.err(event)
  }
  terminal.err(message)
  return 1
}

function registrable(definition: JsonObject): JsonObject {
  return Object.fromEntries(
    Object.entries(definition).filter(
      ([field]) => !READ_ONLY_FIELDS.includes(field),
    ),
  )
}

// Other containers, such as sidecars, are left alone. Returns undefined unless
// exactly one container has the name.
function withImage(
  definition: JsonObject,
  container: string,
  image: string,
): JsonObject | undefined {
  const containers = definition['containerDefinitions']
  if (!Array.isArray(containers)) {
    return undefined
  }

  const isNamed = (candidate: unknown): candidate is JsonObject =>
    isJsonObject(candidate) && candidate['name'] === container
  if (containers.filter(isNamed).length !== 1) {
    return undefined
  }
  return {
    ...definition,
    containerDefinitions: containers.map((candidate: unknown) =>
      isNamed(candidate) ? { ...candidate, image } : candidate,
    ),
  }
}

function repositoryUri(deployable: string, host: RollOutHost): string {
  const command = 'describe-repositories'
  return stringFrom(
    host.aws(
      'ecr',
      command,
      '--repository-names',
      `${PROJECT}-${deployable}`,
      '--query',
      'repositories[0].repositoryUri',
    ),
    ['aws', 'ecr', command],
  )
}

function taskDefinition(nameOrArn: string, host: RollOutHost): JsonObject {
  const command = 'describe-task-definition'
  const definition = host.aws(
    'ecs',
    command,
    '--task-definition',
    nameOrArn,
    '--query',
    'taskDefinition',
  )
  if (!isJsonObject(definition)) {
    throw new CommandFailedError(['aws', 'ecs', command])
  }
  return definition
}

function register(
  definition: JsonObject,
  { environment }: Rollout,
  host: RollOutHost,
): string {
  const command = 'register-task-definition'
  return stringFrom(
    host.aws(
      'ecs',
      command,
      '--cli-input-json',
      JSON.stringify(definition),
      '--tags',
      `key=Project,value=${PROJECT}`,
      `key=Environment,value=${environment}`,
      'key=ManagedBy,value=deploy-workflow',
      '--query',
      'taskDefinition.taskDefinitionArn',
    ),
    ['aws', 'ecs', command],
  )
}

function describeService(
  { cluster, service }: Rollout,
  host: RollOutHost,
): ServiceState | undefined {
  const command = 'describe-services'
  const found = host.aws(
    'ecs',
    command,
    '--cluster',
    cluster,
    '--services',
    service,
    '--query',
    'services[0]',
  )
  if (found === null) {
    return undefined
  }

  const state = isJsonObject(found) ? serviceState(found) : undefined
  if (state === undefined) {
    throw new CommandFailedError(['aws', 'ecs', command])
  }
  return state
}

// Returns undefined if what AWS described isn't a service, as this understands one.
function serviceState(service: JsonObject): ServiceState | undefined {
  const {
    taskDefinition: running,
    deployments,
    runningCount,
    desiredCount,
    events,
  } = service
  if (
    typeof running !== 'string' ||
    !Array.isArray(deployments) ||
    typeof runningCount !== 'number' ||
    typeof desiredCount !== 'number'
  ) {
    return undefined
  }

  const primary = deployments
    .filter(isJsonObject)
    .find((deployment) => deployment['status'] === 'PRIMARY')
  return {
    taskDefinition: running,
    primaryTaskDefinition: optionalString(primary?.['taskDefinition']),
    rolloutState: optionalString(primary?.['rolloutState']),
    deploymentCount: deployments.length,
    runningCount,
    desiredCount,
    latestEvents: Array.isArray(events)
      ? events.filter(isJsonObject).slice(0, LATEST_EVENTS).map(eventLine)
      : [],
  }
}

function eventLine(event: JsonObject): string {
  return [event['createdAt'], event['message']]
    .filter((part) => typeof part === 'string')
    .join('\t')
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function stringFrom(value: unknown, command: readonly string[]): string {
  if (typeof value !== 'string') {
    throw new CommandFailedError(command)
  }
  return value
}

function hostInputs(): RollOutInputs {
  return {
    isContinuousIntegration: (process.env['CI'] ?? '') !== '',
    read: readRepositoryFile,
  }
}

/** Runs the AWS CLI as the profile, or as the process, if there's no profile. */
export function hostOfThisProcess(awsProfile: string | undefined): RollOutHost {
  return {
    headCommit: () =>
      new HostWorkstation().output('git', 'rev-parse', 'HEAD').trim(),
    aws: (...args) => runAws(args, awsProfile),
    now: () => Date.now(),
    // Blocks, as spawnSync does, since these scripts have nothing else to do.
    sleep: (milliseconds) => {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds)
    },
  }
}

// Inherits stderr, so that the AWS CLI says what went wrong. Names only the
// subcommand if it fails, since the rest can hold a whole task definition.
function runAws(
  args: readonly string[],
  awsProfile: string | undefined,
): unknown {
  const failed = new CommandFailedError(['aws', ...args.slice(0, 2)])
  const result = spawnSync('aws', [...args, '--output', 'json'], {
    encoding: 'utf8',
    env:
      awsProfile === undefined
        ? process.env
        : { ...process.env, AWS_PROFILE: awsProfile },
    stdio: ['inherit', 'pipe', 'inherit'],
  })
  if (result.error !== undefined || result.status !== 0) {
    throw failed
  }

  const printed = result.stdout.trim()
  try {
    return printed === '' ? null : (JSON.parse(printed) as unknown)
  } catch {
    throw failed
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
