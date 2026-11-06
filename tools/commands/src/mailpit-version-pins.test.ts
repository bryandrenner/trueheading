/**
 * Tests that Mailpit is the same image under `just start` as in the email library's SMTP
 * tests, since each pins it in a file of its own.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url))

function readRepositoryFile(path: string): string {
  return readFileSync(join(REPOSITORY_ROOT, path), 'utf8')
}

/** The image the AppHost pins, as `registry/image:tag@sha256:digest`. */
function appHostImage(): string {
  const [, image, tag, registry, digest] =
    /AddContainer\("mailpit", "([^"]+)", "([^"]+)"\)\s*\.WithImageRegistry\("([^"]+)"\)\s*\.WithImageSHA256\("([^"]+)"\)/.exec(
      readRepositoryFile('apps/app-host/AppHost.cs'),
    ) ?? []
  if (
    image === undefined ||
    tag === undefined ||
    registry === undefined ||
    digest === undefined
  ) {
    throw new Error(
      'The AppHost pins no Mailpit image by registry, tag, and digest.',
    )
  }

  return `${registry}/${image}:${tag}@sha256:${digest}`
}

describe('Mailpit', () => {
  it('is the same image locally and in the SMTP tests', () => {
    expect(
      readRepositoryFile('libs/email-smtp-tests/MailpitFixture.cs'),
    ).toContain(`"${appHostImage()}"`)
  })
})
