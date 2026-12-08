import { vi } from 'vitest'

type Respond = (body: Record<string, unknown>) => Response | Promise<Response>

/** What the identity host answers with, once it has sent the email. */
export function noContent(): Response {
  return new Response(null, { status: 204 })
}

/** What the identity host answers with, once a link or a code has signed in. */
export function signedIn(returnUrl: string): Response {
  return Response.json({ returnUrl })
}

/** A problem with a `code`, as the identity host answers a refusal. */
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

/**
 * Stands in for the identity host's JSON endpoints, for signing in and changing the
 * email, each answering as `responses` says, by its path, such as `/api/sign-in/email`. Restore it with
 * `vi.restoreAllMocks`.
 *
 * @returns Each call's path and JSON body, in order.
 */
export function stubSignInApi(responses: Record<string, Respond>) {
  const calls: { path: string; body: Record<string, unknown> }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : input
    const path = new URL(url, window.location.href).pathname
    // The pages send a JSON string.
    const sent = init?.body
    const body = (typeof sent === 'string' ? JSON.parse(sent) : {}) as Record<
      string,
      unknown
    >
    calls.push({ path, body })
    const respond = responses[path]
    if (respond === undefined) {
      throw new Error(`Nothing stands in for ${path}.`)
    }
    return respond(body)
  })

  return calls
}
