import { beforeAll, describe, expect, it } from 'vitest'
import {
  localImage,
  startContainer,
  type RunningContainer,
} from './support/container.ts'

const expectedSecurityHeaders = {
  'content-security-policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy':
    'camera=(), geolocation=(), microphone=(), payment=(), usb=()',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
}

describe('homepage image', () => {
  let container: RunningContainer

  beforeAll(async () => {
    container = await startContainer(await localImage('public-website'), 8080)
    return () => container.stop()
  })

  it('serves the homepage', async () => {
    const response = await fetch(container.baseUrl)

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toMatch(/^text\/html/)
    expect(await response.text()).toContain('<h1>B2C Starter</h1>')
  })

  // Where the API's settings point the web client's join step, locally.
  it.each([
    ['/terms', 'Terms of service'],
    ['/privacy', 'Privacy policy'],
  ])('serves %s', async (path, heading) => {
    const response = await fetch(new URL(path, container.baseUrl))

    expect(response.status).toBe(200)
    expect(await response.text()).toContain(`<h1>${heading}</h1>`)
  })

  it('answers an unknown path with a 404', async () => {
    const response = await fetch(new URL('/no-such-page', container.baseUrl))

    expect(response.status).toBe(404)
  })

  it('runs nginx as a non-root user', async () => {
    const users = await container.processUsers()

    expect(users).not.toHaveLength(0)
    expect(users.filter((user) => user === 'root' || user === '0')).toEqual([])
  })

  it.each(['/', '/no-such-page'])(
    'sends restrictive security headers for %s',
    async (path) => {
      const response = await fetch(new URL(path, container.baseUrl))

      expect(securityHeadersOf(response)).toEqual(expectedSecurityHeaders)
    },
  )

  it("doesn't reveal nginx's version", async () => {
    const response = await fetch(container.baseUrl)

    expect(response.headers.get('server')).toBe('nginx')
  })
})

function securityHeadersOf(response: Response): Record<string, string | null> {
  return Object.fromEntries(
    Object.keys(expectedSecurityHeaders).map((name) => [
      name,
      response.headers.get(name),
    ]),
  )
}
