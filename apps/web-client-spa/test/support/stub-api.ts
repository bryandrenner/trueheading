import { vi } from 'vitest'
import type { User } from '../../src/user-query.ts'

/** Who's signed in, unless a test says otherwise. */
export const SIGNED_IN_USER: User = {
  email: 'someone@example.test',
  signOutUrl: '/bff/sign-out?sessionId=the-session',
}

/** Who the API says is calling, unless a test says otherwise. */
export const CALLER = {
  subject: '0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e1f',
  email: 'someone@example.test',
}

/** What the API answers `/internal/me` with, for `caller`. */
export function me(
  caller: { subject: string; email: string | null } = CALLER,
): Response {
  return Response.json(caller)
}

/** What the BFF answers with when it can't reach the API. */
export function badGateway(): Response {
  return Response.json(
    { status: 502, code: 'serverError' },
    { status: 502, headers: { 'Content-Type': 'application/problem+json' } },
  )
}

/** What the BFF answers `/bff/user` with when no one is signed in. */
export function unauthorized(): Response {
  return Response.json(
    { status: 401, code: 'unauthorized' },
    { status: 401, headers: { 'Content-Type': 'application/problem+json' } },
  )
}

/**
 * Stands in for the BFF: `/bff/user` answers with `user`, or as signed out for `null`,
 * and every call to the API with `respond`. Restore it with `vi.restoreAllMocks`.
 *
 * @returns The spy, whose calls each hold what the page asked for.
 */
export function stubApi(
  respond: () => Response | Promise<Response> = () =>
    Promise.reject(new Error('Nothing stands in for the API.')),
  user: User | null | (() => Response | Promise<Response>) = SIGNED_IN_USER,
) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    if (pathOf(input) !== '/bff/user') {
      return respond()
    }
    if (typeof user === 'function') {
      return user()
    }
    return user === null ? unauthorized() : Response.json(user)
  })
}

/** The path of what a page asked for, from a call to the spy. */
export function pathOf(input: unknown): string {
  const url =
    input instanceof Request
      ? input.url
      : input instanceof URL
        ? input.href
        : String(input)
  return new URL(url, window.location.href).pathname
}

/** The paths the page asked the API for, in order, leaving out `/bff/user`. */
export function apiPaths(fetch: ReturnType<typeof stubApi>): string[] {
  return fetch.mock.calls
    .map(([input]) => pathOf(input))
    .filter((path) => path !== '/bff/user')
}
