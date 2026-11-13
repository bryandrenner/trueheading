/**
 * Calls the identity host's sign-in endpoints, in `EmailSignInEndpoints.cs`. Each
 * takes and returns JSON, and answers a refusal with a problem, whose `code` the pages
 * branch on, rather than on its English `title`.
 */

/** What the identity host refused with, from its problem details. */
export interface Problem {
  status: number
  /** A stable code, such as `wrongCode`, or `networkError` when nothing answered. */
  code: string
  /** The fields that were refused, by name, such as `email`. */
  errors?: Record<string, string[]>
  /** With `wrongCode`, how many more codes may be tried. */
  attemptsLeft?: number
}

export type Result<T> = { ok: true; value: T } | { ok: false; problem: Problem }

/** Where to send the browser once it's signed in. */
export interface SignedIn {
  returnUrl: string
}

/**
 * Asks for an email with a link and a code, which supersedes any sent before. It sets
 * the cookie that the code needs, in this browser.
 *
 * @param returnUrl Where to go once signed in, such as a client's authorization
 * request. The identity host ignores one that isn't local.
 */
export function requestSignInEmail(
  email: string,
  returnUrl: string | undefined,
): Promise<Result<undefined>> {
  return post('/api/sign-in/email', { email, returnUrl }, () =>
    Promise.resolve(undefined),
  )
}

/** Signs this browser in with the code, if it's the browser that asked for it. */
export function redeemCode(code: string): Promise<Result<SignedIn>> {
  return post('/api/sign-in/code', { code }, readSignedIn)
}

/** Signs this browser in with the link's token, which works once. */
export function redeemLink(token: string): Promise<Result<SignedIn>> {
  return post('/api/sign-in/link', { token }, readSignedIn)
}

/** Which email the link is for, without using it up. */
export function emailForLink(token: string): Promise<Result<string>> {
  return post('/api/sign-in/link/email', { token }, async (response) => {
    const { email } = (await response.json()) as { email: string }
    return email
  })
}

async function readSignedIn(response: Response): Promise<SignedIn> {
  const { returnUrl } = (await response.json()) as SignedIn
  return { returnUrl }
}

async function post<T>(
  path: string,
  body: unknown,
  read: (response: Response) => Promise<T>,
): Promise<Result<T>> {
  let response: Response
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    // `fetch` rejects only when nothing answered, such as when the browser is offline.
    return { ok: false, problem: { status: 0, code: 'networkError' } }
  }

  return response.ok
    ? { ok: true, value: await read(response) }
    : { ok: false, problem: await readProblem(response) }
}

// Something other than the identity host, such as a proxy, may answer without a
// problem, so the status alone stands in for one.
async function readProblem(response: Response): Promise<Problem> {
  const isProblem = response.headers
    .get('Content-Type')
    ?.startsWith('application/problem+json')
  if (isProblem !== true) {
    return { status: response.status, code: 'serverError' }
  }

  const problem = (await response.json()) as Partial<Problem>
  return {
    status: response.status,
    code: problem.code ?? 'serverError',
    ...(problem.errors === undefined ? {} : { errors: problem.errors }),
    ...(problem.attemptsLeft === undefined
      ? {}
      : { attemptsLeft: problem.attemptsLeft }),
  }
}
