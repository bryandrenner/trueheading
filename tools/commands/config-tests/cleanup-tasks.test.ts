/**
 * Tests what `mise clean` and `mise nuke` delete, and above all what they never do,
 * by running mise.toml's real tasks in a repository made for the test.
 */

import {
  execFileSync,
  spawnSync,
  type SpawnSyncReturns,
} from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stringify } from 'smol-toml'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readMiseConfig } from './support/mise-config.ts'

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

const OUTPUT = [
  '.astro/types.d.ts',
  '.local/image.tar',
  '.local/messages.json',
  'TestResults/results.trx',
  'artifacts/api.nupkg',
  'bin/Debug/api.dll',
  'bin/Release/api.dll',
  'dist/index.html',
  'obj/project.assets.json',
  'storybook-static/index.html',
  'test-results/trace.zip',
  'node_modules/.astro/cache',
  'node_modules/.vite/cache',
  'node_modules/.vite-temp/cache',
  'node_modules/.vitest-cache/cache',
]
const PROJECTS = ['', 'apps/api/', 'apps/new-and-untracked/']
const GENERATED = PROJECTS.flatMap((project) =>
  OUTPUT.map((path) => `${project}${path}`),
)

const DEPENDENCIES = [
  'node_modules/nx/index.js',
  'apps/api/node_modules/package/index.js',
  'infra/dns/.terraform/providers/provider',
]

// What a contributor can't make again, and what isn't generated.
const KEPT = [
  '.env',
  '.local/notes.md',
  'envs/dev/workstation-config.yaml',
  'envs/dev/workstation-secrets.enc.yaml',
  'infra/dns/.terraform.lock.hcl',
  'infra/dns/terraform.tfstate',
  'apps/api/openapi/api_public.json',
  'apps/api/src/bin/index.ts',
  'src/index.ts',
]

// What a worktree in the repository would hold, which is another checkout's.
const OTHER_CHECKOUT = [
  'other/apps/api/project.json',
  'other/apps/api/bin/api.dll',
]

let root: string

beforeEach(() => {
  // Its real path, as Git and mise name it, since macOS's is through a link.
  root = realpathSync(mkdtempSync(join(tmpdir(), 'cleanup-tasks-')))
  const { settings, task_config, tasks } = readMiseConfig()
  write(
    'mise.toml',
    stringify({
      settings: { task: settings.task },
      task_config,
      tasks: {
        clean: tasks['clean'],
        'delete-deps': tasks['delete-deps'],
        nuke: tasks['nuke'],
      },
    }),
  )
  copyFileSync(join(REPOSITORY_ROOT, '.gitignore'), join(root, '.gitignore'))
  git(root)
  write('project.json')
  write('apps/api/project.json')
  write('envs/dev/live-config.yaml')
  execFileSync('git', ['add', '.'], { cwd: root })

  write('apps/new-and-untracked/project.json')
  for (const path of [...GENERATED, ...DEPENDENCIES, ...KEPT]) {
    write(path)
  }
  // As .NET does.
  write('apps/api/bin/Debug/project.json')
  for (const path of OTHER_CHECKOUT) {
    write(path)
  }
  git(join(root, 'other'))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('mise clean', () => {
  it('deletes only generated files, in each project’s folder', () => {
    expect(run('clean').status).toBe(0)

    expect(present(GENERATED)).toEqual([])
    expect(missing([...KEPT, ...DEPENDENCIES, ...OTHER_CHECKOUT])).toEqual([])
  })

  // A shell can inherit another checkout's NX_WORKSPACE_ROOT_PATH, which Nx trusts
  // over its working directory.
  it('resets this checkout’s Nx', () => {
    writeNx('echo "$NX_WORKSPACE_ROOT_PATH $*" > nx-ran')

    run('clean', { NX_WORKSPACE_ROOT_PATH: '/elsewhere' })

    expect(readFileSync(join(root, 'nx-ran'), 'utf8')).toBe(`${root} reset\n`)
  })
})

describe('mise nuke', () => {
  // So that Enter, pressed too soon, deletes nothing.
  it('has “no” selected when it asks', () => {
    expect(readMiseConfig().tasks['nuke']?.confirm).toMatchObject({
      default: 'no',
    })
  })

  it('deletes nothing unless you confirm', () => {
    const { status, stderr } = run('nuke')

    expect(status).not.toBe(0)
    expect(stderr).toContain('confirmation')
    expect(
      missing([...GENERATED, ...DEPENDENCIES, ...KEPT, ...OTHER_CHECKOUT]),
    ).toEqual([])
  })

  it('doesn’t ask with CI=true, and never deletes configs, secrets, or state', () => {
    write('.vscode/mise-tools/node')

    const { status, stdout } = run('nuke', { CI: 'true' })

    expect(status).toBe(0)
    expect(
      present([...GENERATED, ...DEPENDENCIES, '.vscode/mise-tools/node']),
    ).toEqual([])
    expect(missing(KEPT)).toEqual([])
    for (const path of [
      '.env',
      '.local/',
      'envs/dev/workstation-secrets.enc.yaml',
      'infra/dns/terraform.tfstate',
    ]) {
      expect(stdout).toContain(`  ${path}\n`)
    }
  })

  it('stops, keeping the dependencies, if cleaning fails', () => {
    writeNx('exit 3')

    expect(run('nuke', { CI: 'true' }).status).not.toBe(0)
    expect(present(GENERATED)).toEqual([])
    expect(missing(DEPENDENCIES)).toEqual([])
  })
})

/** Runs a task with no terminal, and none of your own mise settings. */
function run(
  task: string,
  env: Record<string, string> = {},
): SpawnSyncReturns<string> {
  return spawnSync('mise', ['run', task], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      // Node leaves out a variable that's undefined.
      CI: undefined,
      MISE_YES: undefined,
      MISE_GLOBAL_CONFIG_FILE: join(root, 'no-global-config.toml'),
      MISE_TRUSTED_CONFIG_PATHS: root,
      ...env,
    },
  })
}

function git(folder: string): void {
  execFileSync('git', ['init', '--quiet', '.'], { cwd: folder })
}

function write(path: string, content = ''): void {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), content)
}

/** Stands in for Nx, with a shell script. */
function writeNx(script: string): void {
  write('node_modules/.bin/nx', `#!/bin/sh\n${script}\n`)
  chmodSync(join(root, 'node_modules/.bin/nx'), 0o755)
}

function present(paths: readonly string[]): readonly string[] {
  return paths.filter((path) => existsSync(join(root, path)))
}

function missing(paths: readonly string[]): readonly string[] {
  return paths.filter((path) => !existsSync(join(root, path)))
}
