/**
 * Tests that everything naming a Node version names the same one, down to the
 * patch, so that workstations, CI, and images all build with the same Node.
 *
 * mise.lock pins it, and mise installs it on workstations, in CI, and in cloud
 * sessions. package.json's `devEngines` names it as the floor of its range, so
 * that npm refuses an older Node. An image's base can't read it, since its tag
 * is pinned beside a digest, so this checks each one. It knows images whose
 * name is `node`. A base that spells the version another way, such as
 * `distroless/nodejs26`, needs a case here.
 */

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { lockedVersion } from './support/mise-config.ts'

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

const PINNED = lockedVersion('node')

describe('the Node version pins', () => {
  it("agree between mise.lock and the floor of package.json's devEngines", () => {
    const { devEngines } = JSON.parse(readRepositoryFile('package.json')) as {
      devEngines: { runtime: { name: string; version: string } }
    }

    expect(devEngines.runtime).toMatchObject({
      name: 'node',
      version: `^${PINNED}`,
    })
  })

  it('agree between mise.lock and every image with a Node base', () => {
    const versions = containerfiles().flatMap((path) =>
      nodeBaseImageTags(readRepositoryFile(path)).map((tag) => ({ path, tag })),
    )

    expect(versions.filter(({ tag }) => tag !== PINNED)).toEqual([])
  })
})

describe('nodeBaseImageTags', () => {
  it.each([
    ['FROM node:26.12.1', '26.12.1'],
    ['FROM node:26.12.1-alpine', '26.12.1'],
    ['FROM docker.io/library/node:26.12.1-alpine@sha256:abc123', '26.12.1'],
    ['FROM --platform=linux/amd64 node:26.12.1 AS build', '26.12.1'],
    ['from node:26.12.1', '26.12.1'],
  ])('finds the version in `%s`', (line, tag) => {
    expect(nodeBaseImageTags(line)).toEqual([tag])
  })

  // Each of these fails the check above, rather than slipping past it.
  it.each([
    ['FROM node:26-alpine', '26'],
    ['FROM node:lts', 'lts'],
    ['FROM node', 'latest'],
    ['FROM node AS build', 'latest'],
    ['FROM node:${NODE_VERSION}', '${NODE_VERSION}'],
  ])('reports the loose tag in `%s`', (line, tag) => {
    expect(nodeBaseImageTags(line)).toEqual([tag])
  })

  it('finds each stage of a multi-stage build', () => {
    const containerfile = [
      'FROM node:26.12.1-alpine AS build',
      'RUN npm ci',
      'FROM docker.io/nginxinc/nginx-unprivileged:1.31.7-alpine@sha256:abc123',
    ].join('\n')

    expect(nodeBaseImageTags(containerfile)).toEqual(['26.12.1'])
  })

  it.each([
    'FROM docker.io/nginxinc/nginx-unprivileged:1.31.7-alpine',
    'FROM example.com/not-node:26.0.0',
    '# FROM node:24',
    'RUN echo FROM node:24',
  ])('ignores `%s`', (line) => {
    expect(nodeBaseImageTags(line)).toEqual([])
  })
})

/** Names the version tag of each `FROM` that uses a `node` image. */
function nodeBaseImageTags(containerfile: string): string[] {
  const nodeBase =
    /^FROM\s+(?:--\S+\s+)*(?:\S+\/)?node(?::([^\s@-]+)\S*)?(?:@\S+)?(?:\s|$)/gim
  return [...containerfile.matchAll(nodeBase)].map(
    (match) => match[1] ?? 'latest',
  )
}

/** Lists the image definitions that git tracks or would. */
function containerfiles(): string[] {
  return execFileSync(
    'git',
    [
      'ls-files',
      '--cached',
      '--others',
      '--exclude-standard',
      '*Containerfile*',
      '*Dockerfile*',
    ],
    { cwd: REPOSITORY_ROOT, encoding: 'utf8' },
  )
    .split('\n')
    .filter((path) => path !== '')
}

function readRepositoryFile(path: string): string {
  return readFileSync(join(REPOSITORY_ROOT, path), 'utf8')
}
