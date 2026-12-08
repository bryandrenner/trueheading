/**
 * A workstation for the tests of what checks Podman, which answers as one in a
 * given state would, and records each command that would run.
 */

import type { PodmanWorkstation } from '../check-workstation.ts'

export interface PodmanMachine {
  State: string
  Resources: { Memory: number }
}

export function podmanMachine(
  memoryMib = 4096,
  state = 'running',
): PodmanMachine {
  return { State: state, Resources: { Memory: memoryMib } }
}

export interface PodmanState {
  operatingSystem?: string
  hasPodman?: boolean
  podmanVersion?: string
  /** The Podman machine, or none, which is the default only on Linux. */
  machine?: PodmanMachine | null
  isRunning?: boolean
}

export class FakePodmanWorkstation implements PodmanWorkstation {
  readonly calls: string[] = []
  private readonly state: PodmanState

  constructor(state: PodmanState = {}) {
    this.state = state
  }

  operatingSystem(): string {
    return this.state.operatingSystem ?? 'darwin'
  }

  hasCommand(command: string): boolean {
    return command === 'podman' && (this.state.hasPodman ?? true)
  }

  output(...command: readonly string[]): string {
    const line = this.record(command)
    if (line === 'podman --version') {
      return this.state.podmanVersion ?? 'podman version 6.1.4'
    }
    if (line === 'podman machine inspect') {
      const machine = this.machine()
      return JSON.stringify(machine === null ? [] : [machine])
    }
    throw new Error(`Unexpected command: ${line}`)
  }

  succeeds(...command: readonly string[]): boolean {
    const line = this.record(command)
    if (line === 'podman machine inspect') {
      return this.machine() !== null
    }
    if (line === 'podman info') {
      return this.state.isRunning ?? true
    }
    throw new Error(`Unexpected command: ${line}`)
  }

  private machine(): PodmanMachine | null {
    return this.state.machine === undefined
      ? podmanMachine()
      : this.state.machine
  }

  private record(command: readonly string[]): string {
    const line = command.join(' ')
    this.calls.push(line)
    return line
  }
}
