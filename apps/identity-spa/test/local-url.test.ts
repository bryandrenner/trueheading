import { describe, expect, it } from 'vitest'
import { isLocalUrl } from '../src/local-url.ts'

describe('a URL on the identity host', () => {
  it.each(['/', '/connect/authorize?client_id=web-client', '/a//b'])(
    'is %s',
    (url) => {
      expect(isLocalUrl(url)).toBe(true)
    },
  )
})

describe('a URL that could leave the identity host', () => {
  it.each([
    ['another site’s', 'https://evil.example/'],
    ['another site’s, without a scheme', '//evil.example/'],
    ['another site’s, as browsers read a backslash', '/\\evil.example/'],
    ['a script', 'javascript:alert(1)'],
    ['a relative path', 'connect/authorize'],
    ['nothing', ''],
    ['one with a line break', '/a\nLocation: https://evil.example/'],
    ['one with a C1 control character', '/a\u0085'],
  ])('is %s', (_what, url) => {
    expect(isLocalUrl(url)).toBe(false)
  })
})
