/**
 * Runs a deployable's smoke tests, which check the deploy environment from
 * outside, after each rollout. The `smoke-test` Nx target runs it.
 *
 * The tests send their requests to DEPLOYED_URL. This sets it to the public
 * website's URL in the selected deploy environment, which is the environment's
 * base domain, from its live-config.yaml (see Hostnames, in
 * docs/engineering/technical-spec.md). A DEPLOYED_URL that's already set wins,
 * such as to test an instance that isn't a deploy environment.
 *
 * Smoke tests change nothing, so this doesn't ask to confirm the environment.
 *
 * Usage, from anywhere in the repository:
 *
 *     nx smoke-test public-website
 *     DEPLOYED_URL=https://b2cstarter.example.com nx smoke-test public-website
 */

import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  type DeployEnvironmentInputs,
  resolveDeployEnvironment,
} from './deploy-environment.ts'
import {
  knownEnvironments,
  type Loaded,
  loadLiveConfig,
  readRepositoryFile,
} from './environment-files.ts'
import {
  CommandFailedError,
  hostTerminal,
  isContinuousIntegration,
  type Terminal,
} from './workstation.ts'

const USAGE = `Usage: smoke-test <project-root>

Runs the project's smoke tests against the deploy environment, at DEPLOYED_URL,
which is the public website's URL there, unless it's already set.`

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

// Also keeps the path inside the repository.
const PROJECT_ROOT = /^(?:apps|libs)\/[a-z][a-z0-9-]*$/

/** What decides the URL, and runs the tests, which tests can replace. */
export interface SmokeTestHost extends DeployEnvironmentInputs {
  /** The DEPLOYED_URL variable. */
  readonly deployedUrl: string | undefined
  /** Runs the project's smoke tests at the URL, and returns their exit code. */
  runSmokeTests(projectRoot: string, deployedUrl: string): number
}

/** Runs the smoke tests, and returns the process's exit code. */
export function main(
  args: readonly string[],
  loadHost: () => SmokeTestHost = hostOfThisProcess,
  terminal: Terminal = hostTerminal,
): number {
  const [projectRoot, ...rest] = args
  if (projectRoot === '--help') {
    terminal.out(USAGE)
    return 0
  }
  if (
    projectRoot === undefined ||
    rest.length > 0 ||
    !PROJECT_ROOT.test(projectRoot)
  ) {
    terminal.err(USAGE)
    return 2
  }

  const host = loadHost()
  const url = deployedUrl(host)
  if (url.status === 'unavailable') {
    terminal.err(url.problem)
    return 1
  }

  terminal.out(`==> Smoke-testing ${url.values}`)
  try {
    return host.runSmokeTests(projectRoot, url.values)
  } catch (error) {
    if (error instanceof CommandFailedError) {
      terminal.err(error.message)
      return 1
    }
    throw error
  }
}

function deployedUrl(host: SmokeTestHost): Loaded<string> {
  if (host.deployedUrl !== undefined && host.deployedUrl !== '') {
    return { status: 'loaded', values: host.deployedUrl }
  }

  const environment = resolveDeployEnvironment(host)
  if (environment.status === 'unavailable') {
    return environment
  }
  const config = loadLiveConfig(environment.name, host.read)
  return config.status === 'loaded'
    ? { status: 'loaded', values: `https://${config.values.baseDomain}` }
    : config
}

/** Runs Vitest through the PATH, which Nx starts with node_modules/.bin. */
export function hostOfThisProcess(): SmokeTestHost {
  return {
    deployEnv: process.env['DEPLOY_ENV'],
    deployedUrl: process.env['DEPLOYED_URL'],
    isContinuousIntegration: isContinuousIntegration(),
    knownEnvironments: knownEnvironments(),
    read: readRepositoryFile,
    runSmokeTests: (projectRoot, url) => {
      const args = ['run', '--project', 'smoke']
      const result = spawnSync('vitest', args, {
        cwd: `${REPOSITORY_ROOT}${projectRoot}`,
        env: { ...process.env, DEPLOYED_URL: url },
        stdio: 'inherit',
      })
      if (result.error !== undefined) {
        throw new CommandFailedError(['vitest', ...args])
      }
      return result.status ?? 1
    },
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2))
}
