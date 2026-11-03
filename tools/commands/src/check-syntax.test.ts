import { spawnSync, execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  CSHARPIER_SYNTAX_ERROR,
  main,
  type Parsers,
  PRETTIER_UNFORMATTED,
  RepositoryParsers,
  TOFU_UNFORMATTED,
} from './check-syntax.ts'
import { CommandFailedError, type Terminal } from './workstation.ts'

const REPOSITORY_ROOT = new URL('../../../', import.meta.url).pathname

interface ParserResults {
  prettier?: number
  tofu?: number
  csharpier?: string
  bash?: number
  shellScripts?: readonly string[]
  missingTool?: string
}

/** Answers as parsers would, recording what ran. */
class FakeParsers implements Parsers {
  readonly commands: (readonly string[])[] = []
  private readonly results: ParserResults

  constructor(results: ParserResults = {}) {
    this.results = results
  }

  run(command: readonly string[]): number {
    this.commands.push(command)
    if (command[0] === this.results.missingTool) {
      throw new CommandFailedError(command)
    }
    switch (command[0]) {
      case 'npx':
        return this.results.prettier ?? 0
      case 'tofu':
        return this.results.tofu ?? 0
      default:
        return this.results.bash ?? 0
    }
  }

  output(): string {
    return this.results.csharpier ?? ''
  }

  shellScripts(): readonly string[] {
    return this.results.shellScripts ?? []
  }

  deployableConfigurations(): readonly string[] {
    return ['apps/api/infra']
  }
}

function run(results: ParserResults = {}): {
  exitCode: number
  stderr: string
  commands: (readonly string[])[]
} {
  const parsers = new FakeParsers(results)
  const errors: string[] = []
  const terminal: Terminal = {
    out: () => undefined,
    err: (line) => errors.push(line),
  }
  const exitCode = main(parsers, terminal)
  return { exitCode, stderr: errors.join('\n'), commands: parsers.commands }
}

describe('main', () => {
  it('passes when everything parses', () => {
    expect(run().exitCode).toBe(0)
  })

  it('ignores files that only are not formatted', () => {
    const { exitCode } = run({
      prettier: PRETTIER_UNFORMATTED,
      tofu: TOFU_UNFORMATTED,
      csharpier: 'Error ./a.cs - Was not formatted.\n  class A { }\n',
    })

    expect(exitCode).toBe(0)
  })

  it('fails when Prettier cannot parse a file', () => {
    expect(run({ prettier: 2 }).exitCode).toBe(1)
  })

  it('fails when OpenTofu cannot parse a file', () => {
    expect(run({ tofu: 2 }).exitCode).toBe(1)
  })

  it('names each deployable configuration, rather than all of apps', () => {
    const tofu = run().commands.find(([file]) => file === 'tofu')

    expect(tofu?.slice(-2)).toEqual(['infra', 'apps/api/infra'])
  })

  it('fails when CSharpier cannot parse a file, printing only the errors', () => {
    const { exitCode, stderr } = run({
      csharpier: [
        'Error ./a.cs - Was not formatted due to syntax errors.',
        '  (1,10): error CS1513: } expected',
        'Checked 1 files in 69ms.',
      ].join('\n'),
    })

    expect(exitCode).toBe(1)
    expect(stderr).toContain('error CS1513')
    expect(stderr).not.toContain('Checked 1 files')
  })

  it('fails when Bash cannot parse a script', () => {
    const { exitCode } = run({ shellScripts: ['broken.sh'], bash: 2 })

    expect(exitCode).toBe(1)
  })

  it('runs every parser, rather than stopping at the first failure', () => {
    const { exitCode, commands } = run({
      prettier: 2,
      shellScripts: ['fine.sh'],
    })

    expect(exitCode).toBe(1)
    expect(commands.map(([file]) => file)).toEqual(['npx', 'tofu', 'bash'])
  })

  it('reports a missing tool, rather than raising', () => {
    const { exitCode, stderr } = run({ missingTool: 'tofu' })

    expect(exitCode).toBe(1)
    expect(stderr).toContain("Couldn't check syntax")
    expect(stderr).toContain('tofu')
  })
})

describe('RepositoryParsers', () => {
  let root: string
  let parsers: RepositoryParsers

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'check-syntax-'))
    execFileSync('git', ['init', '--quiet', '.'], { cwd: root })
    parsers = new RepositoryParsers(root)
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  it('lists tracked and new scripts, skipping ignored and deleted ones', () => {
    writeFileSync(join(root, '.gitignore'), 'ignored.sh\n')
    writeFileSync(join(root, 'ignored.sh'), '')
    writeFileSync(join(root, 'tracked.sh'), '')
    writeFileSync(join(root, 'deleted.sh'), '')
    writeFileSync(join(root, 'new.sh'), '')
    execFileSync('git', ['add', 'tracked.sh', 'deleted.sh'], { cwd: root })
    rmSync(join(root, 'deleted.sh'))

    expect([...parsers.shellScripts()].sort()).toEqual(['new.sh', 'tracked.sh'])
  })

  it('finds each deployable configuration, but not its packages', () => {
    mkdirSync(join(root, 'apps/api/infra'), { recursive: true })
    mkdirSync(join(root, 'apps/api/node_modules/a/infra'), { recursive: true })

    expect(parsers.deployableConfigurations()).toEqual(['apps/api/infra'])
  })

  it('tells a script that parses from one that does not, through Bash', () => {
    writeFileSync(join(root, 'fine.sh'), 'if true; then echo a; fi\n')
    writeFileSync(join(root, 'broken.sh'), 'if true; then\n')

    expect(parsers.run(['bash', '-n', 'fine.sh'])).toBe(0)
    expect(parsers.run(['bash', '-n', 'broken.sh'])).toBe(2)
  })

  it('fails naming a command that cannot start', () => {
    expect(() => parsers.run(['no-such-command'])).toThrow(CommandFailedError)
    expect(() => parsers.output(['no-such-command'])).toThrow(
      CommandFailedError,
    )
  })
})

// Runs the pinned CSharpier, since a new version could reword its message.
// `just verify` restores it, so this runs there.
describe('CSharpier', () => {
  const restored =
    spawnSync('dotnet', ['csharpier', '--version'], { cwd: REPOSITORY_ROOT })
      .status === 0

  it.skipIf(!restored)('still says so when a file does not parse', () => {
    const directory = mkdtempSync(join(tmpdir(), 'check-syntax-'))
    const source = join(directory, 'Broken.cs')
    writeFileSync(source, 'class Broken {\n')

    const result = spawnSync('dotnet', ['csharpier', 'check', source], {
      cwd: REPOSITORY_ROOT,
      encoding: 'utf8',
    })
    rmSync(directory, { recursive: true, force: true })

    expect(result.stdout + result.stderr).toContain(CSHARPIER_SYNTAX_ERROR)
  })
})
