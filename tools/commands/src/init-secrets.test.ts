import { describe, expect, it } from 'vitest'
import { type InitSecretsHost, main } from './init-secrets.ts'
import type { Terminal } from './workstation.ts'

const SECRETS = 'envs/dev/workstation-secrets.enc.yaml'
const EXAMPLE = 'envs/example/workstation-secrets.enc.yaml'

/** A deployer of dev, who has no secrets file yet. */
const A_DEPLOYER = ['.env', 'envs/dev/workstation-config.yaml']

interface State {
  /** The files that exist, besides the example's. */
  files?: readonly string[]
  canEncrypt?: boolean
}

function hostIn(
  state: State = {},
  overrides: Partial<InitSecretsHost> = {},
): { host: InitSecretsHost; changes: string[] } {
  const files = new Set([EXAMPLE, ...(state.files ?? A_DEPLOYER)])
  const changes: string[] = []
  return {
    changes,
    host: {
      deployEnv: undefined,
      isContinuousIntegration: false,
      knownEnvironments: ['dev'],
      read: (path) => {
        if (!files.has(path)) {
          return undefined
        }
        return path === '.env' ? 'DEPLOY_ENV=dev\n' : 'contents'
      },
      sops: {
        encryptInPlace: (path) => {
          changes.push(`encrypt ${path}`)
          return state.canEncrypt ?? true
        },
      },
      copy: (from, to) => {
        changes.push(`copy ${from} ${to}`)
        files.add(to)
      },
      remove: (path) => {
        changes.push(`remove ${path}`)
        files.delete(path)
      },
      ...overrides,
    },
  }
}

function run(
  host: InitSecretsHost,
  ...args: string[]
): { exitCode: number; stdout: string; stderr: string } {
  const out: string[] = []
  const err: string[] = []
  const terminal: Terminal = {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  }
  const exitCode = main(args, () => host, terminal)
  return { exitCode, stdout: out.join('\n'), stderr: err.join('\n') }
}

describe('a deployer without a secrets file', () => {
  it('gets an encrypted copy of the example’s', () => {
    const { host, changes } = hostIn()

    const result = run(host)

    expect(result.exitCode).toBe(0)
    expect(changes).toEqual([
      `copy ${EXAMPLE} ${SECRETS}`,
      `encrypt ${SECRETS}`,
    ])
    expect(result.stdout).toBe(
      `==> Created ${SECRETS} from the example's, encrypted`,
    )
  })

  it('keeps no copy that SOPS can’t encrypt, and says how to set it up', () => {
    const { host, changes } = hostIn({ canEncrypt: false })

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(changes).toEqual([
      `copy ${EXAMPLE} ${SECRETS}`,
      `encrypt ${SECRETS}`,
      `remove ${SECRETS}`,
    ])
    expect(result.stderr).toContain('Set up SOPS as Get operator access')
    expect(result.stderr).toContain('mise prep-secrets')
  })
})

describe('what changes nothing', () => {
  it('is a secrets file that exists', () => {
    const { host, changes } = hostIn({ files: [...A_DEPLOYER, SECRETS] })

    expect(run(host)).toEqual({ exitCode: 0, stdout: '', stderr: '' })
    expect(changes).toEqual([])
  })

  it('is a contributor who doesn’t deploy to the environment', () => {
    const { host, changes } = hostIn({ files: ['.env'] })

    expect(run(host)).toEqual({ exitCode: 0, stdout: '', stderr: '' })
    expect(changes).toEqual([])
  })

  it('is CI, which provides its own secrets', () => {
    const { host, changes } = hostIn(
      { files: [] },
      { isContinuousIntegration: true },
    )

    expect(run(host)).toEqual({ exitCode: 0, stdout: '', stderr: '' })
    expect(changes).toEqual([])
  })
})

describe('main', () => {
  it('names how to select a deploy environment, if none is', () => {
    const { host, changes } = hostIn({
      files: ['envs/dev/workstation-config.yaml'],
    })

    const result = run(host)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('mise select-deploy-env <name>')
    expect(changes).toEqual([])
  })

  it.each([[['extra']], [['--quiet']]])('refuses %j', (args: string[]) => {
    const { host, changes } = hostIn()

    expect(run(host, ...args).exitCode).toBe(2)
    expect(changes).toEqual([])
  })

  it('prints its usage with --help', () => {
    const { host } = hostIn()

    expect(run(host, '--help').stdout).toContain('Usage:')
  })
})
