/**
 * Pushes a deployable's image, as `nx package` built it for HEAD, to the
 * deployable's registry in the deploy environment's account, tagged with HEAD's
 * full SHA. Tags are immutable, so if the registry already has the tag, it pushes
 * nothing. The `publish` Nx target runs it, after testing and scanning the image.
 * See Publish and roll out by hand, in docs/engineering/how-tos/deploying.md.
 *
 * It changes nothing that runs in the deploy environment, so it doesn't ask to
 * confirm the environment. deploy-runner.ts says which environment and AWS
 * credentials this uses.
 *
 * Usage, from anywhere in the repository:
 *
 *     nx publish public-website
 */

import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  awsFailed,
  awsJson,
  awsOutput,
  type DeployInputs,
  hostDeployInputs,
  PROJECT,
  runDeployCommand,
  spawnAws,
} from './deploy-runner.ts'
import {
  CommandFailedError,
  HostWorkstation,
  hostTerminal,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: publish <deployable>

Pushes HEAD's image of the deployable to its registry in the deploy environment's
account.`

// The services run on x86-64 (see each deployable's infra/ folder), which CI's
// runners build for. An image built on an Arm workstation would never start.
const SERVICE_ARCHITECTURE = 'amd64'

/** What this runs, which tests can replace. */
export interface PushImageHost {
  /** What `git status` reports, which is empty for a clean working tree. */
  uncommittedChanges(): string
  headCommit(): string
  /** Returns undefined if Podman has no such image. */
  imageArchitecture(image: string): string | undefined
  repositoryUri(repository: string): string
  isPushed(repository: string, tag: string): boolean
  push(localImage: string, remoteImage: string): void
}

/** Pushes the deployable's image, and returns the process's exit code. */
export function main(
  args: readonly string[],
  loadInputs: () => DeployInputs = hostDeployInputs,
  hostAs: (awsProfile: string | undefined) => PushImageHost = hostOfThisProcess,
  terminal: Terminal = hostTerminal,
): number {
  return runDeployCommand(
    {
      usage: USAGE,
      change: () => undefined,
      run: ({ deployable }, awsProfile) =>
        pushImage(deployable, hostAs(awsProfile), terminal),
    },
    args,
    loadInputs,
    terminal,
  )
}

function pushImage(
  deployable: string,
  host: PushImageHost,
  terminal: Terminal,
): number {
  // `nx package` includes uncommitted changes, though the tag names only HEAD.
  // Once pushed, the tag would name those changes for good.
  if (host.uncommittedChanges() !== '') {
    terminal.err(
      'The working tree has uncommitted changes, which the image may include. Commit or stash them, then build the image again.',
    )
    return 1
  }

  const commit = host.headCommit()
  const repository = `${PROJECT}-${deployable}`
  const localImage = `${repository}:${commit}`

  const architecture = host.imageArchitecture(localImage)
  if (architecture === undefined) {
    terminal.err(
      `Podman has no image ${localImage}. Build it with: nx package ${deployable}`,
    )
    return 1
  }
  if (architecture !== SERVICE_ARCHITECTURE) {
    terminal.err(
      `${localImage} is built for ${architecture}, but the services run on ${SERVICE_ARCHITECTURE}. Push it from the deploy workflow instead.`,
    )
    return 1
  }

  const remoteImage = `${host.repositoryUri(repository)}:${commit}`
  if (host.isPushed(repository, commit)) {
    terminal.out(`==> ${remoteImage} is already pushed`)
    return 0
  }

  terminal.out(`==> Pushing ${remoteImage}`)
  host.push(localImage, remoteImage)
  return 0
}

/** Runs the AWS CLI as the profile, or as the process, if there's no profile. */
export function hostOfThisProcess(
  awsProfile: string | undefined,
): PushImageHost {
  const workstation = new HostWorkstation()
  return {
    uncommittedChanges: () =>
      workstation.output('git', 'status', '--porcelain').trim(),
    headCommit: () => workstation.output('git', 'rev-parse', 'HEAD').trim(),
    imageArchitecture: podmanImageArchitecture,
    repositoryUri: (repository) => {
      const args = [
        'ecr',
        'describe-repositories',
        '--repository-names',
        repository,
        '--query',
        'repositories[0].repositoryUri',
      ]
      const uri = awsJson(args, awsProfile)
      if (typeof uri !== 'string') {
        throw awsFailed(args)
      }
      return uri
    },
    isPushed: (repository, tag) => isPushed(repository, tag, awsProfile),
    push: (localImage, remoteImage) => {
      push(localImage, remoteImage, awsProfile)
    },
  }
}

function podmanImageArchitecture(image: string): string | undefined {
  const result = spawnSync(
    'podman',
    ['image', 'inspect', '--format', '{{.Architecture}}', image],
    { encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] },
  )
  return result.error === undefined && result.status === 0
    ? result.stdout.trim()
    : undefined
}

function isPushed(
  repository: string,
  tag: string,
  awsProfile: string | undefined,
): boolean {
  const args = [
    'ecr',
    'describe-images',
    '--repository-name',
    repository,
    '--image-ids',
    `imageTag=${tag}`,
    '--output',
    'json',
  ]
  const result = spawnAws(args, awsProfile, 'pipe')
  if (result.error !== undefined) {
    throw awsFailed(args)
  }
  if (result.status === 0) {
    return true
  }
  if (result.stderr.includes('ImageNotFoundException')) {
    return false
  }

  console.error(result.stderr.trim())
  throw awsFailed(args)
}

function push(
  localImage: string,
  remoteImage: string,
  awsProfile: string | undefined,
): void {
  const registry = remoteImage.split('/')[0] ?? ''
  const password = awsOutput(['ecr', 'get-login-password'], awsProfile).trim()

  withThrowawayAuthFile((authFile) => {
    // The password goes through stdin, to stay out of the process list.
    runPodman(
      [
        'login',
        '--authfile',
        authFile,
        '--username',
        'AWS',
        '--password-stdin',
        registry,
      ],
      password,
    )
    runPodman(['push', '--authfile', authFile, localImage, remoteImage])
  })
}

// So the registry's token doesn't outlive the push in Podman's own credentials
// file. Podman reads this before logging in, and rejects an empty file as invalid
// JSON, so it starts as an empty object.
function withThrowawayAuthFile(use: (authFile: string) => void): void {
  const folder = mkdtempSync(join(tmpdir(), 'publish-'))
  // Without a handler, a signal ends Node at once, leaving the token on disk. With
  // one, spawnSync returns once Podman stops, so `finally` still runs.
  const waitForPodman = (): void => undefined
  process.on('SIGINT', waitForPodman)
  process.on('SIGTERM', waitForPodman)
  try {
    const authFile = join(folder, 'auth.json')
    writeFileSync(authFile, '{}', { mode: 0o600 })
    use(authFile)
  } finally {
    rmSync(folder, { recursive: true, force: true })
    process.off('SIGINT', waitForPodman)
    process.off('SIGTERM', waitForPodman)
  }
}

function runPodman(args: readonly string[], input?: string): void {
  const result = spawnSync('podman', args, {
    encoding: 'utf8',
    stdio: [input === undefined ? 'inherit' : 'pipe', 'inherit', 'inherit'],
    ...(input === undefined ? {} : { input }),
  })
  if (result.error !== undefined || result.status !== 0) {
    throw new CommandFailedError(['podman', ...args.slice(0, 1)])
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
