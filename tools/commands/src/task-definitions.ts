/**
 * What the scripts that run a new image share: finding its registry, and registering
 * a revision of a task definition, with only that image changed. OpenTofu owns each
 * task definition's shape (see the deployable's infra/ folder), and these own which
 * image it runs.
 */

import { awsJson, PROJECT } from './deploy-runner.ts'
import { isJsonObject, type JsonObject } from './json-schema.ts'
import { CommandFailedError, HostWorkstation } from './workstation.ts'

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

/** What these scripts run and wait on, which tests can replace. */
export interface DeployHost {
  headCommit(): string
  /** Runs the AWS CLI, and returns the JSON that it printed. */
  aws(...args: readonly string[]): unknown
  /** The time, in milliseconds. */
  now(): number
  sleep(milliseconds: number): void
}

/** The image of the deployable, as HEAD built it, in its registry. */
export function headImage(deployable: string, host: DeployHost): string {
  return `${repositoryUri(deployable, host)}:${host.headCommit()}`
}

export function describeTaskDefinition(
  nameOrArn: string,
  host: DeployHost,
): JsonObject {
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

/** What of a described task definition can be registered again. */
export function registrable(definition: JsonObject): JsonObject {
  return Object.fromEntries(
    Object.entries(definition).filter(
      ([field]) => !READ_ONLY_FIELDS.includes(field),
    ),
  )
}

/**
 * Other containers, such as sidecars, are left alone. Returns undefined unless
 * exactly one container has the name.
 */
export function withImage(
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

/** Registers a revision, and returns its ARN. */
export function register(
  definition: JsonObject,
  environment: string,
  host: DeployHost,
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

/** The string that AWS returned, or fails, rather than guessing. */
export function stringFrom(value: unknown, command: readonly string[]): string {
  if (typeof value !== 'string') {
    throw new CommandFailedError(command)
  }
  return value
}

export function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

/** Runs the AWS CLI as the profile, or as the process, if there's no profile. */
export function hostOfThisProcess(awsProfile: string | undefined): DeployHost {
  return {
    headCommit: () =>
      new HostWorkstation().output('git', 'rev-parse', 'HEAD').trim(),
    aws: (...args) => awsJson(args, awsProfile),
    now: () => Date.now(),
    // Blocks, as spawnSync does, since these scripts have nothing else to do.
    sleep: (milliseconds) => {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds)
    },
  }
}

function repositoryUri(deployable: string, host: DeployHost): string {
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
