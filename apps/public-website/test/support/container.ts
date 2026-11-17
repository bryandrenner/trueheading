import { execFile } from 'node:child_process'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'

const exec = promisify(execFile)

/** A container started with Podman, with one port published on loopback. */
export interface RunningContainer {
  /** The published port's base URL, such as `http://127.0.0.1:49152/`. */
  readonly baseUrl: URL
  /** The user, by name or UID, of each process in the container. */
  processUsers(): Promise<string[]>
  /** Stops and removes the container. */
  stop(): Promise<void>
}

/**
 * Whether this host's kernel supports IPv6 at all, which the website's nginx needs, since
 * it also listens on IPv6, and exits at once without it. On Linux, a container shares the
 * host's kernel, so this says whether the image can run here. Elsewhere, Podman's
 * machine has IPv6 whatever this host has, so only the one error counts.
 */
export async function hostSupportsIpv6(): Promise<boolean> {
  const server = createServer()
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen({ host: '::', port: 0, ipv6Only: true }, resolve)
    })
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'EAFNOSUPPORT'
  } finally {
    server.close()
  }
}

/**
 * The local image that `nx package <project>` builds: named for the project
 * with the `b2c-starter-` prefix, and tagged with `HEAD`'s full SHA.
 */
export async function localImage(project: string): Promise<string> {
  const { stdout } = await exec('git', ['rev-parse', 'HEAD'])
  return `b2c-starter-${project}:${stdout.trim()}`
}

/**
 * Starts a container from a local image, and waits until its published port
 * answers HTTP requests.
 */
export async function startContainer(
  image: string,
  containerPort: number,
): Promise<RunningContainer> {
  await assertImageExists(image)

  const { stdout } = await podman(
    'run',
    '--detach',
    '--rm',
    '--publish',
    `127.0.0.1::${String(containerPort)}`,
    image,
  )
  const id = stdout.trim()

  try {
    const baseUrl = await publishedUrl(id, containerPort)
    await waitUntilAnswering(baseUrl)
    return {
      baseUrl,
      processUsers: () => processUsers(id),
      stop: () => stop(id),
    }
  } catch (error) {
    await stop(id)
    throw error
  }
}

const startupTimeoutMs = 10_000
const pollIntervalMs = 100

function podman(...args: string[]) {
  return exec('podman', args)
}

async function assertImageExists(image: string): Promise<void> {
  try {
    await podman('image', 'exists', image)
  } catch (error) {
    throw new Error(
      `Podman has no image ${image}. Build it with \`npx nx package <project>\`, and check that Podman is running.`,
      { cause: error },
    )
  }
}

async function publishedUrl(id: string, containerPort: number): Promise<URL> {
  // Prints the host address, such as `127.0.0.1:49152`.
  const { stdout } = await podman('port', id, `${String(containerPort)}/tcp`)
  const hostAddress = stdout.trim().split('\n')[0]
  if (!hostAddress) {
    throw new Error(
      `Container ${id} doesn't publish port ${String(containerPort)}.`,
    )
  }
  return new URL(`http://${hostAddress}/`)
}

async function waitUntilAnswering(baseUrl: URL): Promise<void> {
  const deadline = Date.now() + startupTimeoutMs
  for (;;) {
    try {
      await fetch(baseUrl)
      return
    } catch (error) {
      if (Date.now() > deadline) {
        throw new Error(
          `Nothing answered at ${baseUrl.href} within ${String(startupTimeoutMs)} ms.`,
          {
            cause: error,
          },
        )
      }
      await delay(pollIntervalMs)
    }
  }
}

async function processUsers(id: string): Promise<string[]> {
  // Prints a `USER` heading, then one line per process.
  const { stdout } = await podman('top', id, 'user')
  return stdout
    .trim()
    .split('\n')
    .slice(1)
    .map((user) => user.trim())
}

async function stop(id: string): Promise<void> {
  await podman('rm', '--force', '--ignore', id)
}
