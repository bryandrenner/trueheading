import { beforeAll, describe, expect, it } from 'vitest'
import {
  hostSupportsIpv6,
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

// So that a host without IPv6, such as a Claude Code cloud session's VM, skips these,
// rather than failing, and says so. CI's runners and workstations have it.
const canRunImage = await hostSupportsIpv6()
if (!canRunImage) {
  // Not through `console`, which Vitest drops for a file whose tests all skip.
  process.stderr.write(
    'Skipping the public website’s image tests: this host’s kernel has no IPv6, which its nginx listens on.\n',
  )
}

describe.skipIf(!canRunImage)('homepage image', () => {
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

  // A stylesheet from the site's own origin, since the Content Security Policy blocks
  // inline styles, carrying the design tokens that the SPAs share.
  it('serves the stylesheet that the homepage links to', async () => {
    const html = await (await fetch(container.baseUrl)).text()
    const href = /<link rel="stylesheet" href="(\/[^"]+\.css)">/.exec(html)?.[1]

    expect(href).toBeDefined()
    const response = await fetch(new URL(href ?? '', container.baseUrl))

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toMatch(/^text\/css/)
    expect(await response.text()).toContain('--primary:')
  })

  // The skin's files, from `libs/ui/public/`, from the site's own origin, since the
  // Content Security Policy blocks inline scripts.
  it.each([
    ['/color-scheme.js', /^(text|application)\/javascript/],
    ['/favicon.svg', /^image\/svg\+xml/],
  ])('serves %s, which the homepage names', async (path, contentType) => {
    const html = await (await fetch(container.baseUrl)).text()
    expect(html).toContain(`"${path}"`)

    const response = await fetch(new URL(path, container.baseUrl))

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toMatch(contentType)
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
