/**
 * Tests that `mise <task>` runs each task in mise.toml, and that each `mise
 * <word>` the repository names is a task or a command of mise's.
 *
 * `mise <task>` is shorthand for `mise run <task>`, and it runs mise's own
 * command, or alias, of that name instead, if there is one. `mise dr`, for one,
 * runs `mise doctor`.
 */

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { readMiseConfig } from './support/mise-config.ts'

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

// The tracked files that name commands to run. Proposals are left out, since
// they name commands that don't exist yet.
const MENTIONING_FILES = /\.(md|ts|cs|sh|ya?ml|tf|hcl|json|toml)$/
const PROPOSALS = 'docs/engineering/proposals/'

// `mise <word>`, in backticks, or after a colon, as in "Start it with: mise
// session-up".
const MENTION = /(?:`|: )(?:CI=true )?mise ([a-z][\w-]*)(?![\w'’])/g

const tasks = taskNames()
const commands = miseCommands()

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
