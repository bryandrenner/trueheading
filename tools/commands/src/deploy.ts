/**
 * Rolls out HEAD's image of a deployable to its service in the deploy environment,
 * and waits until the service is stable. The `deploy` Nx target runs it, after
 * publishing the image. See Publish and roll out by hand, in
 * docs/engineering/how-tos/deploying.md.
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
 * Except in CI, it asks the contributor to confirm the deploy environment first.
 * deploy-runner.ts says which environment and AWS credentials this uses.
 *
 * Usage, from anywhere in the repository:
 *
 *     nx deploy public-website
 */

import { isDeepStrictEqual } from 'node:util'
import {
  type DeployInputs,
  type DeployTarget,
  hostDeployInputs,
  PROJECT,
  runDeployCommand,
} from './deploy-runner.ts'
import { isJsonObject, type JsonObject } from './json-schema.ts'
import {
  type DeployHost,
  describeTaskDefinition,
  headImage,
  hostOfThisProcess,
  optionalString,
  register,
  registrable,
  withImage,
} from './task-definitions.ts'
import {
  CommandFailedError,
  hostTerminal,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: deploy <deployable>

Rolls out HEAD's image of the deployable to its service in the deploy
environment, and waits until the service is stable.`

const TIMEOUT_SECONDS = 900

const POLL_INTERVAL_SECONDS = 15

const LATEST_EVENTS = 10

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
  loadInputs: () => DeployInputs = hostDeployInputs,
  hostAs: (awsProfile: string | undefined) => DeployHost = hostOfThisProcess,
  terminal: Terminal = hostTerminal,
): number {
  return runDeployCommand(
    {
      usage: USAGE,
      change: (deployable) => `This rolls out ${deployable}`,
      run: (target, awsProfile) =>
        rollOut(rolloutOf(target), hostAs(awsProfile), terminal),
    },
    args,
    loadInputs,
    terminal,
  )
}

function rolloutOf({ deployable, environment }: DeployTarget): Rollout {
  const cluster = `${PROJECT}-${environment}`
  return {
    deployable,
    environment,
    cluster,
    service: `${cluster}-${deployable}`,
  }
}

function rollOut(
  rollout: Rollout,
  host: DeployHost,
  terminal: Terminal,
): number {
  const { deployable, environment, cluster, service } = rollout
  const image = headImage(deployable, host)

  const running = describeService(rollout, host)
  if (running === undefined) {
    terminal.err(
      `There's no service ${service} in the cluster ${cluster}. Apply apps/${deployable}/infra first.`,
    )
    return 1
  }

  // The family's name is the service's.
  const wanted = withImage(
    registrable(describeTaskDefinition(service, host)),
    deployable,
    image,
  )
  if (wanted === undefined) {
    terminal.err(
      `The task definition needs exactly one container named ${deployable}.`,
    )
    return 1
  }
  const current = registrable(
    describeTaskDefinition(running.taskDefinition, host),
  )

  // Ignores the order of each object's keys, which doesn't change what runs.
  if (isDeepStrictEqual(wanted, current)) {
    terminal.out(`==> ${service} already runs ${image}`)
    return waitUntilStable(rollout, running.taskDefinition, host, terminal)
  }

  terminal.out(`==> Registering a task definition for ${image}`)
  const target = register(wanted, environment, host)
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
  host: DeployHost,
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

function describeService(
  { cluster, service }: Rollout,
  host: DeployHost,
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

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
