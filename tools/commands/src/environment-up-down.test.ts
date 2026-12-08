import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { type EnvironmentCommands, main } from './environment-up-down.ts'
import type { Terminal } from './workstation.ts'

interface CommandsState {
  checkDeployEnvExitCode?: number
  /** Each configuration that fails, with its exit code. */
  tofuExitCodes?: Readonly<Record<string, number>>
}

const APPLY_ORDER = [
  'infra/egress',
  'infra/platform',
  'apps/db-migrator/infra',
  'apps/api/infra',
  'apps/public-website/infra',
]

function commandsIn(state: CommandsState = {}): {
  commands: EnvironmentCommands
  runs: string[]
} {
  const runs: string[] = []
  const commands: EnvironmentCommands = {
    checkDeployEnv: (environment) => {
      runs.push(`check-deploy-env ${environment}`)
      return state.checkDeployEnvExitCode ?? 0
    },
    tofu: (action, configuration, environment) => {
      runs.push(`${action} ${configuration} ${environment}`)
      return state.tofuExitCodes?.[configuration] ?? 0
    },
  }
  return { commands, runs }
}

function run(
  args: readonly string[],
  commands: EnvironmentCommands,
): { exitCode: number; stdout: string; stderr: string } {
  const out: string[] = []
  const err: string[] = []
  const terminal: Terminal = {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  }
  const exitCode = main(args, commands, terminal)
  return { exitCode, stdout: out.join('\n'), stderr: err.join('\n') }
}

describe('bringing an environment up', () => {
  it('checks access, then applies each configuration, in order', () => {
    const { commands, runs } = commandsIn()

    expect(run(['up', 'dev'], commands).exitCode).toBe(0)

    expect(runs).toEqual([
      'check-deploy-env dev',
      ...APPLY_ORDER.map((configuration) => `apply ${configuration} dev`),
    ])
  })

  it('reminds the operator to roll out, since the registries are empty', () => {
    const { commands } = commandsIn()

    expect(run(['up', 'dev'], commands).stdout).toContain(
      'gh workflow run deploy.yml --ref main',
    )
  })

  it('stops at a failure, returning its exit code, without the reminder', () => {
    const { commands, runs } = commandsIn({
      tofuExitCodes: { 'infra/platform': 3 },
    })

    const result = run(['up', 'dev'], commands)

    expect(result.exitCode).toBe(3)
    expect(result.stdout).toBe('')
    expect(runs).toEqual([
      'check-deploy-env dev',
      'apply infra/egress dev',
      'apply infra/platform dev',
    ])
  })
})

describe('bringing an environment down', () => {
  it('checks access, then destroys each configuration, in reverse', () => {
    const { commands, runs } = commandsIn()

    expect(run(['down', 'dev'], commands).exitCode).toBe(0)

    expect(runs).toEqual([
      'check-deploy-env dev',
      ...APPLY_ORDER.toReversed().map(
        (configuration) => `destroy ${configuration} dev`,
      ),
    ])
  })

  it('leaves the database, and the network it sits in, so its data survives', () => {
    const { commands, runs } = commandsIn()

    run(['down', 'dev'], commands)

    expect(runs).not.toContain('destroy infra/database dev')
    expect(runs).not.toContain('destroy infra/network dev')
  })

  it('stops at a failure, leaving what the others rely on', () => {
    const { commands, runs } = commandsIn({
      tofuExitCodes: { 'apps/public-website/infra': 1 },
    })

    expect(run(['down', 'dev'], commands).exitCode).toBe(1)

    expect(runs).toEqual([
      'check-deploy-env dev',
      'destroy apps/public-website/infra dev',
    ])
  })

  it('has no reminder to roll out', () => {
    const { commands } = commandsIn()

    expect(run(['down', 'dev'], commands).stdout).toBe('')
  })
})

describe('main', () => {
  it.each(['up', 'down'])(
    'changes nothing if the check fails, going %s',
    (direction) => {
      const { commands, runs } = commandsIn({ checkDeployEnvExitCode: 1 })

      expect(run([direction, 'dev'], commands).exitCode).toBe(1)

      expect(runs).toEqual(['check-deploy-env dev'])
    },
  )

  it('acts on the environment it names', () => {
    const { commands, runs } = commandsIn()

    run(['down', 'staging'], commands)

    expect(runs[0]).toBe('check-deploy-env staging')
    expect(runs[1]).toBe('destroy apps/public-website/infra staging')
  })

  it.each([
    [[]],
    [['up']],
    [['down']],
    [['sideways', 'dev']],
    [['dev', 'up']],
    [['up', '']],
    [['down', 'dev', 'extra']],
  ])('refuses %j, running nothing', (args: string[]) => {
    const { commands, runs } = commandsIn()

    const result = run(args, commands)

    expect(result.exitCode).toBe(2)
    expect(result.stderr).toContain('Usage:')
    expect(runs).toEqual([])
  })

  it('prints its usage with --help', () => {
    const { commands, runs } = commandsIn()

    const result = run(['--help'], commands)

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Usage:')
    expect(runs).toEqual([])
  })
})

describe('the configurations', () => {
  it.each(APPLY_ORDER)('%s is an OpenTofu configuration', (configuration) => {
    const versions = new URL(
      `../../../${configuration}/versions.tf`,
      import.meta.url,
    )

    expect(existsSync(versions)).toBe(true)
  })
})

describe('the script', () => {
  const SCRIPT = fileURLToPath(
    new URL('./environment-up-down.ts', import.meta.url),
  )

  // The check fails on a folder that doesn't exist, so this reaches no AWS account,
  // and shows that the name on the command line reaches the real check.
  it('hands the environment it names to the check', () => {
    const result = spawnSync(process.execPath, [SCRIPT, 'down', 'nosuchenv'], {
      encoding: 'utf8',
    })

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('envs/nosuchenv')
  })
})
