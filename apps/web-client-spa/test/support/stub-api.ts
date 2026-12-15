import type { components } from '@workspace/api-client/internal'
import type { components as publicComponents } from '@workspace/api-client/public'
import { vi } from 'vitest'
import type { JoinStatus } from '../../src/account/join-query.ts'
import type { User } from '../../src/account/user-query.ts'
import type { BusinessItem } from '../../src/business-items/business-item.ts'
import type { Subitem } from '../../src/subitems/subitem.ts'

type Caller = components['schemas']['Caller']
type BusinessItemPage = publicComponents['schemas']['BusinessItemPage']
type SubitemPage = publicComponents['schemas']['SubitemPage']

/** Who's signed in, unless a test says otherwise. */
export const SIGNED_IN_USER: User = {
  email: 'someone@example.test',
  signOutUrl: '/bff/sign-out?sessionId=the-session',
}

/** Who the API says is calling, unless a test says otherwise. */
export const CALLER: Caller = {
  subject: '0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e1f',
  email: 'someone@example.test',
  displayName: 'Ada',
  team: { id: '0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e20', role: 'owner' },
}

/** What joining asks of a user who has joined, and accepted the current versions. */
export const JOINED: JoinStatus = {
  joined: true,
  minimumAge: 18,
  terms: {
    version: '2026-11-17',
    url: 'https://b2c-starter.test/terms',
    accepted: true,
  },
  privacyPolicy: {
    version: '2026-11-18',
    url: 'https://b2c-starter.test/privacy',
    accepted: true,
  },
  homepageUrl: 'https://b2c-starter.test/',
}

/** What joining asks of a user who hasn't joined. */
export const NOT_JOINED: JoinStatus = {
  ...JOINED,
  joined: false,
  terms: { ...JOINED.terms, accepted: false },
  privacyPolicy: { ...JOINED.privacyPolicy, accepted: false },
}

/** A BusinessItem of the caller's team, unless a test says otherwise. */
export const ITEM = {
  id: '0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e30',
  canonicalId: 'widget-1',
  draft: false,
  name: 'Widget',
  start: '2026-11-17T15:30:00+00:00',
  end: '2026-11-17T17:30:00+00:00',
  measure: '12.5',
  rank: 3,
  tier: 'B',
  notes: 'Fragile.\nKeep dry.',
  version: 3,
  createdAt: '2026-11-17T12:00:00+00:00',
  createdBy: '0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e40',
  createdDevice: 'iPhone · Safari',
  updatedAt: '2026-11-17T13:00:00+00:00',
  updatedBy: '0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e40',
  updatedDevice: null,
  deletedAt: null,
} satisfies BusinessItem

/** What the API answers a list of BusinessItems with, on its only page. */
export function businessItems(...items: BusinessItem[]): Response {
  return businessItemPage(items, null)
}

/** What the API answers a page of BusinessItems with. */
export function businessItemPage(
  items: BusinessItem[],
  nextCursor: string | null,
): Response {
  return Response.json({ items, nextCursor } satisfies BusinessItemPage)
}

/** A subitem of `ITEM`, unless a test says otherwise. */
export const SUBITEM = {
  id: '0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e50',
  businessItemId: ITEM.id,
  canonicalId: 'march-delivery',
  draft: false,
  name: 'March delivery',
  month: '2027-03',
  version: 1,
  createdAt: '2026-12-15T12:00:00+00:00',
  createdBy: '0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e40',
  createdDevice: 'iPhone · Safari',
  updatedAt: '2026-12-15T12:00:00+00:00',
  updatedBy: '0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e40',
  updatedDevice: 'iPhone · Safari',
  deletedAt: null,
} satisfies Subitem

/** What the API answers a list of a business item's subitems with, on its only page. */
export function subitems(...items: Subitem[]): Response {
  return subitemPage(items, null)
}

/** What the API answers a page of a business item's subitems with. */
export function subitemPage(
  items: Subitem[],
  nextCursor: string | null,
): Response {
  return Response.json({ items, nextCursor } satisfies SubitemPage)
}

/** The antiforgery token that the BFF gives, unless a test says otherwise. */
export const ANTIFORGERY_TOKEN = 'the-antiforgery-token'

/** What the API answers `/internal/me` with, for `caller`. */
export function me(caller: Caller = CALLER): Response {
  return Response.json(caller)
}

/** What the API answers `/internal/join` with, for `status`. */
export function joinStatus(status: JoinStatus = JOINED): Response {
  return Response.json(status)
}

/** A problem, as the API or the BFF answers with one. */
export function problem(
  status: number,
  code: string,
  extensions: Record<string, unknown> = {},
): Response {
  return Response.json(
    { status, code, ...extensions },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  )
}

/** What the BFF answers with when it can't reach the API. */
export function badGateway(): Response {
  return problem(502, 'serverError')
}

/** What the BFF answers `/bff/user` with when no one is signed in. */
export function unauthorized(): Response {
  return problem(401, 'unauthorized')
}

type Respond = (request: Request) => Response | Promise<Response>

/**
 * How the stand-in answers each call, by its method and path, such as
 * `'GET /api/internal/me'`.
 */
export type Routes = Partial<Record<string, Respond>>

/**
 * Stands in for the BFF: `/bff/user` answers with `user`, or as signed out for `null`,
 * `/bff/antiforgery-token` with a token, the API's join status as joined, `/internal/me`
 * as `CALLER`, which the app shell's user menu asks for on every page, `ITEM`'s subitems
 * as none, which its page lists, and each call in `routes` as it says. Any other call fails, as if nothing answered. Restore it with
 * `vi.restoreAllMocks`.
 *
 * @returns The spy, whose calls each hold what the page asked for.
 */
export function stubApi(
  routes: Routes = {},
  user: User | null | (() => Response | Promise<Response>) = SIGNED_IN_USER,
) {
  const answers: Routes = {
    'GET /bff/antiforgery-token': () =>
      Response.json({ requestToken: ANTIFORGERY_TOKEN }),
    'GET /api/internal/join': () => joinStatus(),
    'GET /api/internal/me': () => me(),
    [`GET /api/business-items/${ITEM.id}/subitems`]: () => subitems(),
    ...routes,
  }

  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const request = input instanceof Request ? input : new Request(urlOf(input))
    const path = pathOf(request)
    if (path === '/bff/user') {
      if (typeof user === 'function') {
        return user()
      }
      return user === null ? unauthorized() : Response.json(user)
    }

    const respond = answers[`${request.method} ${path}`]
    if (respond === undefined) {
      throw new TypeError(`Nothing stands in for ${request.method} ${path}.`)
    }
    return respond(request)
  })
}

/** The path of what a page asked for, from a call to the spy. */
export function pathOf(input: unknown): string {
  return new URL(urlOf(input)).pathname
}

/** The calls the page made, as `'GET /api/internal/me'`, in order, leaving out `/bff/user`. */
export function calls(fetch: ReturnType<typeof stubApi>): string[] {
  return fetch.mock.calls
    .map(([input]) => input)
    .filter((input) => pathOf(input) !== '/bff/user')
    .map((input) => `${methodOf(input)} ${pathOf(input)}`)
}

/** The requests the page sent to `route`, such as `'POST /api/internal/join'`. */
export function requestsTo(
  fetch: ReturnType<typeof stubApi>,
  route: string,
): Request[] {
  return fetch.mock.calls
    .map(([input]) => input)
    .filter((input) => input instanceof Request)
    .filter((request) => `${request.method} ${pathOf(request)}` === route)
}

function urlOf(input: unknown): string {
  const url =
    input instanceof Request
      ? input.url
      : input instanceof URL
        ? input.href
        : String(input)
  return new URL(url, window.location.href).href
}

function methodOf(input: unknown): string {
  return input instanceof Request ? input.method : 'GET'
}
