/**
 * Tests tools/podman-socket.sh, which mise.toml sources, with stand-ins for `uname`
 * and `podman`.
 */

import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const SCRIPT = join(REPOSITORY_ROOT, 'tools/podman-socket.sh')

const MACHINE = 'echo /tmp/podman/machine-api.sock'
const NO_MACHINE = 'echo "Error: machine does not exist" >&2; exit 125'

describe('podman-socket.sh', () => {
  let standIns: string

  beforeEach(() => {
    standIns = mkdtempSync(join(tmpdir(), 'podman-socket-'))
  })

  afterEach(() => {
    rmSync(standIns, { recursive: true })
  })

  /** What sourcing the script leaves `CONTAINER_HOST` as, and all that it prints. */
  function source(
    operatingSystem: string,
    podman: string,
    env: Record<string, string> = {},
  ): string {
    for (const [name, script] of [
      ['uname', `echo ${operatingSystem}`],
      ['podman', podman],
    ] as const) {
      writeFileSync(join(standIns, name), `#!/bin/sh\n${script}\n`, {
        mode: 0o755,
      })
    }

    return execFileSync(
      '/bin/bash',
      [
        '-c',
        'set -e; source "$1" 2>&1; echo "${CONTAINER_HOST-unset}"',
        '-',
        SCRIPT,
      ],
      { encoding: 'utf8', env: { PATH: `${standIns}:/usr/bin:/bin`, ...env } },
    ).trim()
  }

  it('points Podman at its machine’s socket, on macOS', () => {
    expect(source('Darwin', MACHINE)).toBe(
      'unix:///tmp/podman/machine-api.sock',
    )
  })

  // Set, even to nothing, it would make Podman there look for a remote service.
  it('leaves it unset on Linux, where Podman has no machine', () => {
    expect(source('Linux', MACHINE)).toBe('unset')
  })

  it('leaves it unset, and prints nothing, without a machine, as with Docker', () => {
    expect(source('Darwin', NO_MACHINE)).toBe('unset')
  })

  it('keeps one that’s already set', () => {
    expect(
      source('Darwin', MACHINE, { CONTAINER_HOST: 'ssh://elsewhere' }),
    ).toBe('ssh://elsewhere')
  })

  it('is what mise.toml sources', () => {
    expect(readFileSync(join(REPOSITORY_ROOT, 'mise.toml'), 'utf8')).toContain(
      '_.source = "{{config_root}}/tools/podman-socket.sh"',
    )
  })
})
