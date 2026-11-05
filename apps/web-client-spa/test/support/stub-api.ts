import { vi } from 'vitest'

/** A response with the shape of the API's placeholder greeting. */
export function greetingAt(serverTime: Date): Response {
  return Response.json({ serverTime: serverTime.toISOString() })
}

/** What the BFF answers with when it can't reach the API. */
export function badGateway(): Response {
  return Response.json(
    { status: 502, code: 'serverError' },
    { status: 502, headers: { 'Content-Type': 'application/problem+json' } },
  )
}

/**
 * Stands in for the BFF. Restore it with `vi.restoreAllMocks`.
 *
 * @returns The spy, whose calls each hold the `Request` that the page made.
 */
export function stubApi(respond: () => Response | Promise<Response>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async () => respond())
}
