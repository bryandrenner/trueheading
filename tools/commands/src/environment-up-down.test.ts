import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { type EnvironmentCommands, main } from './environment-up-down.ts'
import type { Terminal } from './workstation.ts'

interface CommandsState {
  /** The selected deploy environment, or undefined if none is. */
  selected?: string | undefined
  isContinuousIntegration?: boolean
  /** What the contributor types when asked. */
  answer?: string
  checkDeployEnvExitCode?: number
  /** Each configuration that fails, with its exit code. */
  tofuExitCodes?: Readonly<Record<string, number>>
}

const NO_SELECTION = 'No deploy environment is selected.'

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
  questions: string[]
} {
  const runs: string[] = []
  const questions: string[] = []
  const selected = 'selected' in state ? state.selected : 'dev'
  const commands: EnvironmentCommands = {
    isContinuousIntegration: state.isContinuousIntegration ?? false,
    ask: (question) => {
      questions.push(question)
      return state.answer ?? selected
    },
    deployEnvironment: () =>
      selected === undefined
        ? { status: 'unavailable', problem: NO_SELECTION }
        : { status: 'selected', name: selected, isFromDeployEnv: false },
    checkDeployEnv: (environment) => {
      runs.push(`check-deploy-env ${environment}`)
      return state.checkDeployEnvExitCode ?? 0
    },
    tofu: (action, configuration, environment) => {
      runs.push(`${action} ${configuration} ${environment}`)
      return state.tofuExitCodes?.[configuration] ?? 0
    },
  }
  return { commands, runs, questions }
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

    expect(run(['up'], commands).exitCode).toBe(0)

    expect(runs).toEqual([
      'check-deploy-env dev',
      ...APPLY_ORDER.map((configuration) => `apply ${configuration} dev`),
    ])
  })

  it('reminds the operator to roll out, since the registries are empty', () => {
    const { commands } = commandsIn()

    expect(run(['up'], commands).stdout).toContain(
      'gh workflow run deploy.yml --ref main',
    )
  })

  it('stops at a failure, returning its exit code, without the reminder', () => {
    const { commands, runs } = commandsIn({
      tofuExitCodes: { 'infra/platform': 3 },
    })

    const result = run(['up'], commands)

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

    expect(run(['down'], commands).exitCode).toBe(0)

    expect(runs).toEqual([
      'check-deploy-env dev',
      ...APPLY_ORDER.toReversed().map(
        (configuration) => `destroy ${configuration} dev`,
      ),
    ])
  })

  it('leaves the database, and the network it sits in, so its data survives', () => {
    const { commands, runs } = commandsIn()

    run(['down'], commands)

    expect(runs).not.toContain('destroy infra/database dev')
    expect(runs).not.toContain('destroy infra/network dev')
  })

  it('stops at a failure, leaving what the others rely on', () => {
    const { commands, runs } = commandsIn({
      tofuExitCodes: { 'apps/public-website/infra': 1 },
    })

    expect(run(['down'], commands).exitCode).toBe(1)

    expect(runs).toEqual([
      'check-deploy-env dev',
      'destroy apps/public-website/infra dev',
    ])
  })

  it('has no reminder to roll out', () => {
    const { commands } = commandsIn()

    expect(run(['down'], commands).stdout).toBe('')
  })
})

describe('main', () => {
  it.each(['up', 'down'])(
    'changes nothing if the check fails, going %s',
    (direction) => {
      const { commands, runs } = commandsIn({ checkDeployEnvExitCode: 1 })

      expect(run([direction], commands).exitCode).toBe(1)

      expect(runs).toEqual(['check-deploy-env dev'])
    },
  )

  it('acts on the selected deploy environment', () => {
    const { commands, runs } = commandsIn({ selected: 'staging' })

    run(['down'], commands)

    expect(runs[0]).toBe('check-deploy-env staging')
    expect(runs[1]).toBe('destroy apps/public-website/infra staging')
  })

  it.each(['up', 'down'])(
    'names the fix, running nothing, without a selection, going %s',
    (direction) => {
      const { commands, runs } = commandsIn({ selected: undefined })

      const result = run([direction], commands)

      expect(result.exitCode).toBe(1)
      expect(result.stderr).toBe(NO_SELECTION)
      expect(runs).toEqual([])
    },
  )

  it.each([
    ['up', 'applies'],
    ['down', 'destroys'],
  ])(
    'has the contributor confirm the deploy environment once, going %s',
    (direction, change) => {
      const { commands, questions } = commandsIn()

      run([direction], commands)

      expect(questions).toEqual([
        `This ${change} ${APPLY_ORDER.join(', ')} in the dev deploy environment. Type dev to continue: `,
      ])
    },
  )

  it.each(['up', 'down'])(
    'changes nothing unless the answer is the name, going %s',
    (direction) => {
      const { commands, runs } = commandsIn({ answer: 'yes' })

      const result = run([direction], commands)

      expect(result.exitCode).toBe(1)
      expect(result.stderr).toContain('nothing changed in dev')
      expect(runs).toEqual(['check-deploy-env dev'])
    },
  )

  it('asks only once the check passes', () => {
    const { commands, questions } = commandsIn({ checkDeployEnvExitCode: 1 })

    run(['up'], commands)

    expect(questions).toEqual([])
  })

  it('asks nothing in CI', () => {
    const { commands, runs, questions } = commandsIn({
      isContinuousIntegration: true,
    })

    expect(run(['down'], commands).exitCode).toBe(0)

    expect(questions).toEqual([])
    expect(runs).toHaveLength(1 + APPLY_ORDER.length)
  })

  it.each([
    [[]],
    [['sideways']],
    [['dev', 'up']],
    [['up', 'dev']],
    [['down', 'extra']],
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

  // The selection fails on a folder that doesn't exist, so this reaches no AWS
  // account, and shows that the real script acts on the selected environment.
  it('acts on the deploy environment that DEPLOY_ENV selects', () => {
    const result = spawnSync(process.execPath, [SCRIPT, 'down'], {
      encoding: 'utf8',
      env: { ...process.env, DEPLOY_ENV: 'nosuchenv' },
    })

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('envs/nosuchenv')
  })
})
