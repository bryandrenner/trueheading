/**
 * Sends each call that changes state with the BFF's antiforgery token, in the header
 * that the BFF checks before it forwards the call, as `AntiforgeryProtection.cs` says.
 * The token comes from the BFF, which only a page from its origin can read, and it's
 * kept until the BFF refuses it, such as once the session has changed, when it asks for
 * a new one, and sends the call again, once.
 */

type Send = (input: string | Request) => Promise<Response>

export const ANTIFORGERY_TOKEN_PATH = '/bff/antiforgery-token'
export const ANTIFORGERY_HEADER = 'X-XSRF-TOKEN'

// What the BFF calls a refused token's problem.
const INVALID_TOKEN_CODE = 'invalidAntiforgeryToken'

// As the BFF lists them, so that any other method, even one no one thought of, sends a
// token.
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'TRACE'])

/**
 * Wraps `send` so that each call that changes state carries the antiforgery token.
 *
 * @param send What sends a request, such as `fetch`.
 */
export function withAntiforgery(
  send: Send,
): (request: Request) => Promise<Response> {
  let token: Promise<string> | undefined

  function currentToken(): Promise<string> {
    if (token === undefined) {
      const requested = requestToken(send)
      token = requested
      // So that a failure is asked again next time, rather than remembered.
      requested.catch(() => {
        if (token === requested) {
          token = undefined
        }
      })
    }
    return token
  }

  return async (request) => {
    if (SAFE_METHODS.has(request.method.toUpperCase())) {
      return send(request)
    }

    // Before sending, which uses up the body.
    const retry = request.clone()
    const response = await send(withToken(request, await currentToken()))
    if (!(await isRefusedToken(response))) {
      return response
    }

    token = undefined
    return send(withToken(retry, await currentToken()))
  }
}

async function requestToken(send: Send): Promise<string> {
  const response = await send(ANTIFORGERY_TOKEN_PATH)
  if (!response.ok) {
    throw new Error(
      `The BFF answered ${String(response.status)} when asked for an antiforgery token.`,
    )
  }
  const { requestToken } = (await response.json()) as { requestToken: string }
  return requestToken
}

function withToken(request: Request, token: string): Request {
  request.headers.set(ANTIFORGERY_HEADER, token)
  return request
}

async function isRefusedToken(response: Response): Promise<boolean> {
  const isProblem = response.headers
    .get('Content-Type')
    ?.startsWith('application/problem+json')
  if (response.status !== 400 || isProblem !== true) {
    return false
  }
  const problem = (await response.clone().json()) as { code?: unknown }
  return problem.code === INVALID_TOKEN_CODE
}
