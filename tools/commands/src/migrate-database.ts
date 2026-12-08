/**
 * Runs HEAD's image of the DB migrator as a one-off task in the deploy
 * environment, waits until it stops, and fails unless it exited with zero. The
 * `migrate-database` Nx target runs it, after publishing the image, and the deploy
 * workflow runs that before deploying anything else. So a failed migration
 * leaves the previous versions serving. See Publish and roll out by hand, in
 * docs/engineering/how-tos/deploying.md.
 *
 * OpenTofu owns the task definition's shape (see apps/db-migrator/infra). This
 * registers a copy of the family's latest revision, with only the image changed,
 * unless that revision already has it. Running it again for the same commit runs the
 * task again, which applies nothing.
 *
 * Except in CI, it asks the contributor to confirm the deploy environment first.
 * deploy-runner.ts says which environment and AWS credentials this uses.
 *
 * Usage, from anywhere in the repository:
 *
 *     nx migrate-database db-migrator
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
  stringFrom,
  withImage,
} from './task-definitions.ts'
import {
  CommandFailedError,
  hostTerminal,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: migrate-database <deployable>

Runs HEAD's image of the DB migrator as a one-off task in the deploy
environment, and fails unless it succeeds.`

const TIMEOUT_SECONDS = 900

const POLL_INTERVAL_SECONDS = 10

interface OneOffTask {
  readonly deployable: string
  readonly environment: string
  // Named as infra/platform and the deployable's infra/ folder name them.
  readonly cluster: string
  readonly family: string
}

interface TaskState {
  readonly lastStatus: string
  readonly stoppedReason: string | undefined
  /** Undefined if the container never ran, such as when its image can't be pulled. */
  readonly exitCode: number | undefined
  readonly containerReason: string | undefined
}

/** Runs the task, and returns the process's exit code. */
export function main(
  args: readonly string[],
  loadInputs: () => DeployInputs = hostDeployInputs,
  hostAs: (awsProfile: string | undefined) => DeployHost = hostOfThisProcess,
  terminal: Terminal = hostTerminal,
): number {
  return runDeployCommand(
    {
      usage: USAGE,
      change: () => 'This migrates the database',
      run: (target, awsProfile) =>
        migrate(oneOffTaskOf(target), hostAs(awsProfile), terminal),
    },
    args,
    loadInputs,
    terminal,
  )
}

function oneOffTaskOf({ deployable, environment }: DeployTarget): OneOffTask {
  const cluster = `${PROJECT}-${environment}`
  return {
    deployable,
    environment,
    cluster,
    family: `${cluster}-${deployable}`,
  }
}

function migrate(
  task: OneOffTask,
  host: DeployHost,
  terminal: Terminal,
): number {
  const image = headImage(task.deployable, host)

  const taskDefinition = taskDefinitionFor(task, image, host, terminal)
  if (taskDefinition === undefined) {
    return 1
  }

  terminal.out(`==> Running ${taskDefinition}`)
  const taskArn = runTask(task, taskDefinition, host, terminal)
  if (taskArn === undefined) {
    return 1
  }

  return waitUntilStopped(task, taskArn, host, terminal)
}

function taskDefinitionFor(
  { deployable, environment, family }: OneOffTask,
  image: string,
  host: DeployHost,
  terminal: Terminal,
): string | undefined {
  const latest = describeTaskDefinition(family, host)
  const current = registrable(latest)
  const wanted = withImage(current, deployable, image)
  if (wanted === undefined) {
    terminal.err(
      `The task definition needs exactly one container named ${deployable}.`,
    )
    return undefined
  }

  // Ignores the order of each object's keys, which doesn't change what runs.
  if (isDeepStrictEqual(wanted, current)) {
    return stringFrom(latest['taskDefinitionArn'], [
      'aws',
      'ecs',
      'describe-task-definition',
    ])
  }

  terminal.out(`==> Registering a task definition for ${image}`)
  return register(wanted, environment, host)
}

// Returns undefined if ECS couldn't place the task, having said why.
function runTask(
  task: OneOffTask,
  taskDefinition: string,
  host: DeployHost,
  terminal: Terminal,
): string | undefined {
  const command = 'run-task'
  const started = host.aws(
    'ecs',
    command,
    '--cluster',
    task.cluster,
    '--task-definition',
    taskDefinition,
    '--capacity-provider-strategy',
    'capacityProvider=FARGATE,weight=1',
    '--network-configuration',
    networkConfiguration(task, host),
    // So the budget counts its cost by the `Project` tag, as with a service's tasks.
    '--enable-ecs-managed-tags',
    '--propagate-tags',
    'TASK_DEFINITION',
    '--started-by',
    'deploy-workflow',
  )
  if (!isJsonObject(started)) {
    throw new CommandFailedError(['aws', 'ecs', command])
  }

  const arn = jsonObjects(started['tasks'])[0]?.['taskArn']
  if (typeof arn === 'string') {
    return arn
  }

  terminal.err(`ECS didn't start the task for ${taskDefinition}:`)
  for (const failure of jsonObjects(started['failures'])) {
    terminal.err(optionalString(failure['reason']) ?? 'It gave no reason.')
  }
  return undefined
}

// The private subnets and the task's own security group, found by the names that
// infra/network and apps/db-migrator/infra give them, since the deploy role has no
// access to OpenTofu's state. Only a service would remember them.
function networkConfiguration(
  { cluster, family }: OneOffTask,
  host: DeployHost,
): string {
  const vpc = stringFrom(
    host.aws(
      'ec2',
      'describe-vpcs',
      '--filters',
      `Name=tag:Name,Values=${cluster}`,
      '--query',
      'Vpcs[0].VpcId',
    ),
    ['aws', 'ec2', 'describe-vpcs'],
  )
  const subnets = stringsFrom(
    host.aws(
      'ec2',
      'describe-subnets',
      '--filters',
      `Name=vpc-id,Values=${vpc}`,
      'Name=tag:Tier,Values=private',
      '--query',
      'Subnets[].SubnetId',
    ),
    ['aws', 'ec2', 'describe-subnets'],
  )
  const securityGroup = stringFrom(
    host.aws(
      'ec2',
      'describe-security-groups',
      '--filters',
      `Name=vpc-id,Values=${vpc}`,
      `Name=group-name,Values=${family}`,
      '--query',
      'SecurityGroups[0].GroupId',
    ),
    ['aws', 'ec2', 'describe-security-groups'],
  )
  return `awsvpcConfiguration={subnets=[${subnets.join(',')}],securityGroups=[${securityGroup}],assignPublicIp=DISABLED}`
}

// Polls until the task stops. An overrunning task is stopped, so that it doesn't
// hold the migrations' lock against the next rollout. Each migration runs in its own
// transaction, so stopping it leaves the database at the last one that completed.
function waitUntilStopped(
  task: OneOffTask,
  taskArn: string,
  host: DeployHost,
  terminal: Terminal,
): number {
  const deadline = host.now() + TIMEOUT_SECONDS * 1000

  terminal.out(`==> Waiting for ${taskArn}`)
  for (;;) {
    const state = describeTask(task, taskArn, host)
    if (state.lastStatus === 'STOPPED') {
      return reportStopped(task, state, terminal)
    }
    if (host.now() >= deadline) {
      host.aws(
        'ecs',
        'stop-task',
        '--cluster',
        task.cluster,
        '--task',
        taskArn,
        '--reason',
        `Still running after ${String(TIMEOUT_SECONDS)} seconds`,
      )
      terminal.err(
        `The DB migrator wasn't done within ${String(TIMEOUT_SECONDS)} seconds, so it was stopped.`,
      )
      terminal.err(whereItsOutputIs(task))
      return 1
    }

    terminal.out(`    ${state.lastStatus}`)
    host.sleep(POLL_INTERVAL_SECONDS * 1000)
  }
}

function reportStopped(
  task: OneOffTask,
  { exitCode, stoppedReason, containerReason }: TaskState,
  terminal: Terminal,
): number {
  if (exitCode === 0) {
    terminal.out('==> The database is up to date')
    return 0
  }

  terminal.err(
    exitCode === undefined
      ? "The DB migrator's task stopped without running it."
      : `The DB migrator failed, with exit code ${String(exitCode)}.`,
  )
  for (const reason of [stoppedReason, containerReason]) {
    if (reason !== undefined) {
      terminal.err(reason)
    }
  }
  terminal.err(whereItsOutputIs(task))
  return 1
}

// Only where, since a database's errors can quote its data, and workflow logs are
// read more widely than the environment's own.
function whereItsOutputIs({ family }: OneOffTask): string {
  return `Its output is in its log group: mise aws logs tail /ecs/${family} --since 1h`
}

function describeTask(
  { cluster, deployable }: OneOffTask,
  taskArn: string,
  host: DeployHost,
): TaskState {
  const command = 'describe-tasks'
  const found = host.aws(
    'ecs',
    command,
    '--cluster',
    cluster,
    '--tasks',
    taskArn,
    '--query',
    'tasks[0]',
  )
  const lastStatus = isJsonObject(found) ? found['lastStatus'] : undefined
  if (!isJsonObject(found) || typeof lastStatus !== 'string') {
    throw new CommandFailedError(['aws', 'ecs', command])
  }

  const container = jsonObjects(found['containers']).find(
    (candidate) => candidate['name'] === deployable,
  )
  const exitCode = container?.['exitCode']
  return {
    lastStatus,
    stoppedReason: optionalString(found['stoppedReason']),
    exitCode: typeof exitCode === 'number' ? exitCode : undefined,
    containerReason: optionalString(container?.['reason']),
  }
}

function jsonObjects(value: unknown): readonly JsonObject[] {
  return Array.isArray(value) ? value.filter(isJsonObject) : []
}

function stringsFrom(
  value: unknown,
  command: readonly string[],
): readonly string[] {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    !value.every((item) => typeof item === 'string')
  ) {
    throw new CommandFailedError(command)
  }
  return value
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
