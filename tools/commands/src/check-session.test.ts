import { describe, expect, it } from 'vitest'
import { check, main } from './check-session.ts'
import {
  FakePodmanWorkstation,
  podmanMachine,
} from './support/podman-workstation.ts'
import { runRecorded, type ScriptRun } from './support/recording-terminal.ts'

function problemsOn(workstation: FakePodmanWorkstation): string[] {
  return [...check(workstation)]
    .filter((finding) => finding.isProblem)
    .map((finding) => finding.message)
}

/** Runs main, and captures what it printed. */
function run(workstation: FakePodmanWorkstation): ScriptRun {
  return runRecorded((terminal) => main([], workstation, terminal))
}

const NOT_RUNNING =
  "The container runtime isn't running. Start it with: mise prep-session"

describe('the container runtime', () => {
  it('has no problems in a session that is up', () => {
    expect(problemsOn(new FakePodmanWorkstation())).toEqual([])
  })

  it('names mise prep-session when it is stopped', () => {
    expect(problemsOn(new FakePodmanWorkstation({ isRunning: false }))).toEqual(
      [NOT_RUNNING],
    )
  })

  it('is checked on Linux, which has no machine', () => {
    const workstation = new FakePodmanWorkstation({
      operatingSystem: 'linux',
      machine: null,
      isRunning: false,
    })

    expect(problemsOn(workstation)).toEqual([NOT_RUNNING])
  })
})

// So that a contributor isn't told to start what they can't.
describe('what the workstation lacks', () => {
  it('is named instead, if Podman is missing', () => {
    const workstation = new FakePodmanWorkstation({ hasPodman: false })

    expect(problemsOn(workstation)).toEqual([
      'podman is unavailable. Install it as Workstation prerequisites, in CONTRIBUTING.md, describes.',
    ])
  })

  it('is named instead, if the Podman machine is missing', () => {
    const workstation = new FakePodmanWorkstation({
      machine: null,
      isRunning: false,
    })

    expect(problemsOn(workstation)).toEqual([
      "There's no Podman machine. Create one with: podman machine init --memory 4096",
    ])
    expect(workstation.calls).not.toContain('podman info')
  })

  it('is named first, if the machine has too little memory', () => {
    const workstation = new FakePodmanWorkstation({
      machine: podmanMachine(2048, 'stopped'),
      isRunning: false,
    })

    expect(problemsOn(workstation)).toEqual([
      'The Podman machine has 2048 MiB of memory, and needs 4096. Give it more with: podman machine set --memory 4096',
      NOT_RUNNING,
    ])
  })
})

describe('main', () => {
  it('names the fix, and exits nonzero, when the runtime is stopped', () => {
    const result = run(new FakePodmanWorkstation({ isRunning: false }))

    expect(result.exitCode).toBe(1)
    expect(result.stdout).not.toContain('No problems found')
    expect(result.stderr).toContain(`Problem: ${NOT_RUNNING}`)
  })
})
