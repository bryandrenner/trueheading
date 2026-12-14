import { describe, expect, it } from 'vitest'
import { checkPodman, main } from './check-workstation.ts'
import {
  FakePodmanWorkstation,
  podmanMachine,
} from './support/podman-workstation.ts'
import { runRecorded, type ScriptRun } from './support/recording-terminal.ts'

function problemsOn(workstation: FakePodmanWorkstation): string[] {
  return [...checkPodman(workstation)]
    .filter((finding) => finding.isProblem)
    .map((finding) => finding.message)
}

/** Runs main, and captures what it printed. */
function run(workstation: FakePodmanWorkstation, ...args: string[]): ScriptRun {
  return runRecorded((terminal) => main(args, workstation, terminal))
}

describe('podman', () => {
  it('has no problems on a workstation that has it', () => {
    expect(problemsOn(new FakePodmanWorkstation())).toEqual([])
  })

  it('says how to install it when it is missing, and never runs it', () => {
    const workstation = new FakePodmanWorkstation({ hasPodman: false })

    expect(problemsOn(workstation)).toEqual([
      'podman is unavailable. Install it as Workstation prerequisites, in CONTRIBUTING.md, describes.',
    ])
    expect(workstation.calls).toEqual([])
  })

  // Starting it is the session's job (see check-session.ts).
  it('needn’t be running', () => {
    const workstation = new FakePodmanWorkstation({ isRunning: false })

    expect(problemsOn(workstation)).toEqual([])
    expect(workstation.calls).not.toContain('podman info')
  })
})

describe('the Podman machine', () => {
  it('is fine with exactly enough memory', () => {
    const workstation = new FakePodmanWorkstation({
      machine: podmanMachine(4096),
    })

    expect(problemsOn(workstation)).toEqual([])
  })

  it('gives a stopped machine with too little memory the command', () => {
    const workstation = new FakePodmanWorkstation({
      machine: podmanMachine(2048, 'stopped'),
      isRunning: false,
    })

    expect(problemsOn(workstation)).toEqual([
      'The Podman machine has 2048 MiB of memory, and needs 4096. Give it more with: podman machine set --memory 4096',
    ])
  })

  it('stops a running machine with too little memory first', () => {
    const workstation = new FakePodmanWorkstation({
      machine: podmanMachine(4095, 'running'),
    })

    expect(problemsOn(workstation)).toEqual([
      'The Podman machine has 4095 MiB of memory, and needs 4096. Give it more with this, which ends the containers in it: podman machine stop && podman machine set --memory 4096 && podman machine start',
    ])
  })

  it('gives a missing machine the command to create it', () => {
    const workstation = new FakePodmanWorkstation({
      machine: null,
      isRunning: false,
    })

    expect(problemsOn(workstation)).toEqual([
      "There's no Podman machine. Create one with: podman machine init --memory 4096",
    ])
  })

  it('needs no machine for a podman symlink to Docker', () => {
    const workstation = new FakePodmanWorkstation({
      podmanVersion: 'Docker version 29.0.0',
      machine: null,
    })

    expect(problemsOn(workstation)).toEqual([])
  })

  it('needs no machine on Linux', () => {
    const workstation = new FakePodmanWorkstation({
      operatingSystem: 'linux',
      machine: null,
    })

    expect(problemsOn(workstation)).toEqual([])
    expect(workstation.calls).toEqual([])
  })
})

describe('main', () => {
  it('names the fix, and exits nonzero, with --quiet too', () => {
    const result = run(new FakePodmanWorkstation({ machine: null }), '--quiet')

    expect(result.exitCode).toBe(1)
    expect(result.stdout).toBe('')
    expect(result.stderr).toContain('podman machine init --memory 4096')
  })
})
