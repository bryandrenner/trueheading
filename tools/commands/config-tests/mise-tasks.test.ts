/**
 * Tests that `mise <task>` runs each task in mise.toml, that each `mise <word>`
 * the repository names is a task or a command of mise's, and that the tasks are
 * the dev handbook's Dev commands standard's.
 *
 * `mise <task>` is shorthand for `mise run <task>`, and it runs mise's own
 * command, or alias, of that name instead, if there is one. `mise dr`, for one,
 * runs `mise doctor`.
 */

import { execFileSync, execSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { readMiseConfig } from './support/mise-config.ts'

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

// The tracked files that name commands to run. Proposals are left out, since
// they name commands that don't exist yet.
const MENTIONING_FILES = /\.(md|ts|cs|sh|ya?ml|tf|hcl|json|toml)$/
const PROPOSALS = 'docs/engineering/proposals/'

// `mise <word>`, in backticks, or after a colon, as in "Start it with: mise
// prep-session".
const MENTION = /(?:`|: )(?:CI=true )?mise ([a-z][\w-]*)(?![\w'’])/g

// The Dev commands standard's commands, and whether it intends you to run each
// yourself, or discourages it, since another command runs it for you. Its test
// suites, which Nx runs, are left out.
const STANDARD_COMMANDS: Readonly<Record<string, 'intended' | 'discouraged'>> =
  {
    prep: 'intended',
    'check-workstation': 'discouraged',
    'prep-deps': 'intended',
    'fetch-deps': 'discouraged',
    'check-deps': 'discouraged',
    'check-lockfiles': 'discouraged',
    'show-outdated-deps': 'intended',
    'audit-deps': 'intended',
    'upgrade-deps': 'intended',
    'delete-deps': 'discouraged',
    'init-configs': 'discouraged',
    'check-configs': 'discouraged',
    'prep-configs': 'intended',
    'init-secrets': 'discouraged',
    'check-secrets': 'discouraged',
    'prep-secrets': 'intended',
    'link-host': 'discouraged',
    'check-host': 'discouraged',
    'prep-host': 'intended',
    'start-session': 'discouraged',
    'check-session': 'discouraged',
    'prep-session': 'intended',
    'stop-session': 'intended',
    'create-db': 'discouraged',
    'migrate-db': 'discouraged',
    'seed-db': 'discouraged',
    'drop-db': 'intended',
    'prep-db': 'intended',
    'preview-infra': 'intended',
    'provision-infra': 'intended',
    'destroy-infra': 'intended',
    'select-deploy-env': 'intended',
    'show-deploy-env': 'intended',
    'check-deploy-env': 'discouraged',
    start: 'intended',
    debug: 'intended',
    format: 'discouraged',
    check: 'intended',
    'check-syntax': 'discouraged',
    typecheck: 'discouraged',
    lint: 'discouraged',
    test: 'intended',
    'smoke-test': 'intended',
    verify: 'intended',
    build: 'intended',
    package: 'intended',
    publish: 'intended',
    deploy: 'intended',
    clean: 'intended',
    nuke: 'intended',
  }

// The repository's own commands, which the standard doesn't name, and which you
// run yourself.
const REPOSITORY_COMMANDS: readonly string[] = [
  'tofu',
  'aws',
  'provision-deploy-env',
  'destroy-deploy-env',
]

// The standard's commands that it discourages running yourself, but that you
// run yourself here. `seed-db`'s is `prep-db`, which this repository doesn't
// have, since `mise start` creates, migrates, and seeds the databases.
const VISIBLE_THOUGH_DISCOURAGED: readonly string[] = ['seed-db']

const tasks = taskNames()
const commands = miseCommands()
const miseTasks = readMiseConfig().tasks

describe('the mise tasks', () => {
  it('include those the repository relies on', () => {
    expect(tasks).toEqual(expect.arrayContaining(['prep', 'verify']))
  })

  // Otherwise the next test would pass however the tasks were named.
  it("are checked against mise's commands and their aliases", () => {
    expect(commands).toEqual(
      expect.arrayContaining(['run', 'tasks', 'doctor', 'dr']),
    )
  })

  it.each(tasks)('%s is not a command of mise’s', (task) => {
    expect(commands).not.toContain(task)
  })
})

describe('each task', () => {
  it.each(Object.keys(miseTasks))(
    '%s is the standard’s, or the repository’s own',
    (name) => {
      expect([
        ...Object.keys(STANDARD_COMMANDS),
        ...REPOSITORY_COMMANDS,
      ]).toContain(name)
    },
  )

  // `mise tasks` then lists only what you'd run yourself.
  it.each(Object.keys(miseTasks))(
    '%s is hidden only if the standard discourages running it',
    (name) => {
      const hidden =
        STANDARD_COMMANDS[name] === 'discouraged' &&
        !VISIBLE_THOUGH_DISCOURAGED.includes(name)

      expect(miseTasks[name]?.hide ?? false).toBe(hidden)
    },
  )
})

describe('prep', () => {
  // So that a contributor who doesn't deploy never has to select a deploy
  // environment, or sign in to AWS.
  it('leaves out what only deploying needs', () => {
    const steps = miseTasks['prep']?.run

    expect(steps).toContainEqual(
      expect.objectContaining({
        task: 'prep-session',
        args: expect.arrayContaining(['--no-aws']) as string[],
      }),
    )
    expect(JSON.stringify(steps)).not.toMatch(/-configs|-secrets|deploy/)
  })
})

describe('delete-deps', () => {
  const DELETED = [
    'node_modules/nx/index.js',
    'apps/web-client-spa/node_modules/.vite/cache',
    'infra/dns/.terraform/providers/provider',
    'infra/dns/.local/.terraform/providers/provider',
    'apps/api/infra/.terraform/terraform.tfstate',
  ]
  // What a contributor can't make again, and what isn't a dependency.
  const KEPT = [
    '.env',
    '.local/notes.md',
    'envs/dev/workstation-secrets.enc.yaml',
    'infra/dns/terraform.tfstate',
    'infra/dns/.terraform.lock.hcl',
    'apps/api/obj/project.assets.json',
    'src/index.ts',
  ]

  it('deletes only the dependencies, through its real command', () => {
    const run = miseTasks['delete-deps']?.run
    if (typeof run !== 'string') {
      throw new Error("mise.toml's delete-deps task has no run script")
    }
    const root = mkdtempSync(join(tmpdir(), 'delete-deps-'))
    try {
      for (const path of [...DELETED, ...KEPT]) {
        mkdirSync(dirname(join(root, path)), { recursive: true })
        writeFileSync(join(root, path), '')
      }

      execSync(run, { cwd: root })

      expect(DELETED.filter((path) => existsSync(join(root, path)))).toEqual([])
      expect(KEPT.filter((path) => !existsSync(join(root, path)))).toEqual([])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

// So that `verify` is `check` and `test` together, locally and in CI.
describe('the verification tasks', () => {
  it.each([
    ['check', ['check_targets', 'ci_check_targets']],
    ['test', ['test_targets', 'ci_test_targets']],
    [
      'verify',
      ['check_targets', 'ci_check_targets', 'test_targets', 'ci_test_targets'],
    ],
  ])('%s runs the targets in %j', (name, lists) => {
    const run = miseTasks[name]?.run

    expect(typeof run).toBe('string')
    for (const list of lists) {
      expect(run).toContain(`{{vars.${list}}}`)
    }
  })

  // So that `mise verify` finds what `CI=true mise verify` would. `CI` changes which
  // targets run, not how strict they are.
  it.each(['check', 'verify'])(
    '%s is as strict locally as with CI=true',
    (name) => {
      const run = miseTasks[name]?.run
      const commands = String(run)
        .split('\n')
        .filter((line) => line.includes('nx run-many'))

      expect(commands).toHaveLength(2)
      for (const command of commands) {
        expect(command).toMatch(/ -c strict$/)
      }
    },
  )
})

describe('each mention of `mise <word>`', () => {
  it('names a task or a command of mise’s', () => {
    const unknown = mentions().filter(
      ({ word }) => !tasks.includes(word) && !commands.includes(word),
    )

    expect(unknown).toEqual([])
  })
})

/** Each task's name, and each of its aliases. */
function taskNames(): readonly string[] {
  return Object.entries(readMiseConfig().tasks).flatMap(([name, task]) => [
    name,
    ...(task.alias === undefined ? [] : [task.alias].flat()),
  ])
}

/**
 * The name and aliases of each of mise's top-level commands, from its CLI spec,
 * in which each is a `cmd` at the start of a line, and its aliases are on an
 * `alias` line indented once beneath it.
 */
function miseCommands(): readonly string[] {
  const spec = execFileSync('mise', ['usage'], { encoding: 'utf8' })
  const names: string[] = []
  let inCommand = false
  for (const line of spec.split('\n')) {
    const command = /^cmd ("?)([\w-]+)\1/.exec(line)
    if (command !== null) {
      names.push(command[2] ?? '')
      inCommand = true
    } else if (/^\S/.test(line)) {
      inCommand = false
    } else if (inCommand && line.startsWith('    alias ')) {
      names.push(...aliasesOn(line))
    }
  }
  return names
}

// The words of an `alias` line up to its first property, such as `hide=#true`,
// except the aliases of options, such as `--timing`.
function aliasesOn(line: string): readonly string[] {
  const words = line.trim().split(/\s+/).slice(1)
  const firstProperty = words.findIndex((word) => word.includes('='))
  return (firstProperty === -1 ? words : words.slice(0, firstProperty))
    .map((word) => word.replaceAll('"', ''))
    .filter((word) => !word.startsWith('-'))
}

interface Mention {
  readonly file: string
  readonly word: string
}

function mentions(): readonly Mention[] {
  return execFileSync('git', ['ls-files'], {
    cwd: REPOSITORY_ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(
      (file) => MENTIONING_FILES.test(file) && !file.startsWith(PROPOSALS),
    )
    .flatMap((file) =>
      [
        ...readFileSync(`${REPOSITORY_ROOT}${file}`, 'utf8').matchAll(MENTION),
      ].map((match) => ({ file, word: match[1] ?? '' })),
    )
}
