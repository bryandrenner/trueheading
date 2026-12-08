import {
  chmodSync,
  mkdtempSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CommandFailedError, HostWorkstation } from './workstation.ts'

describe('HostWorkstation', () => {
  const workstation = new HostWorkstation()

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it.each([
    ['true', true],
    ['1', false],
    ['TRUE', false],
    ['', false],
  ])('treats CI set to "%s" as CI: %s', (value, expected) => {
    vi.stubEnv('CI', value)

    expect(workstation.isContinuousIntegration()).toBe(expected)
  })

  it('finds commands on the PATH', () => {
    expect(workstation.hasCommand('sh')).toBe(true)
    expect(workstation.hasCommand('no-such-command')).toBe(false)
  })

  it('returns what a command printed', () => {
    expect(workstation.output('echo', 'hello')).toBe('hello\n')
  })

  it('names a command that fails', () => {
    expect(() => workstation.output('false')).toThrow(CommandFailedError)
    expect(() => workstation.output('false')).toThrow(
      'This command failed: false',
    )
  })

  it("reports a command's result", () => {
    expect(workstation.succeeds('true')).toBe(true)
    expect(workstation.succeeds('false')).toBe(false)
    expect(workstation.succeeds('no-such-command')).toBe(false)
  })

  it('finds where the first command on the PATH really is, through links', () => {
    const first = directoryWith({ tool: 'executable' })
    const second = directoryWith({ tool: 'executable' })
    const links = directoryWith({})
    symlinkSync(join(first, 'tool'), join(links, 'tool'))
    vi.stubEnv('PATH', [links, second].join(delimiter))

    expect(workstation.commandPath('tool')).toBe(join(first, 'tool'))
    expect(workstation.commandPath('no-such-command')).toBeUndefined()
  })

  it("skips a file on the PATH that it can't run", () => {
    const first = directoryWith({ tool: 'plain' })
    const second = directoryWith({ tool: 'executable' })
    vi.stubEnv('PATH', [first, second].join(delimiter))

    expect(workstation.commandPath('tool')).toBe(join(second, 'tool'))
  })

  it('lists the executable files in a directory, and where each really is', () => {
    const target = directoryWith({ real: 'executable' })
    const directory = directoryWith({ tool: 'executable', notes: 'plain' })
    symlinkSync(join(target, 'real'), join(directory, 'link'))

    expect(
      [...workstation.executablesIn(directory)].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    ).toEqual([
      { name: 'link', path: join(target, 'real') },
      { name: 'tool', path: join(directory, 'tool') },
    ])
  })
})

/** Makes a directory of files, each either executable or plain. */
function directoryWith(files: Record<string, 'executable' | 'plain'>): string {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'workstation-')))
  for (const [name, kind] of Object.entries(files)) {
    const path = join(directory, name)
    writeFileSync(path, '')
    chmodSync(path, kind === 'executable' ? 0o755 : 0o644)
  }
  return directory
}
