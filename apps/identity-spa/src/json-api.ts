/**
 * Calls the identity host's JSON endpoints, such as signing in, in
 * `EmailSignInEndpoints.cs`, and changing the email, in `EmailChangeEndpoints.cs`. Each
 * answers a refusal with a problem, whose `code` the pages branch on, rather than on its
 * English `title`.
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

/** Reads nothing, for an endpoint that answers with no content. */
export function readNothing(): Promise<undefined> {
  return Promise.resolve(undefined)
}

/** Sends `body` as JSON, which the identity host's endpoints require, as a CSRF defence. */
export function post<T>(
  path: string,
  body: unknown,
  read: (response: Response) => Promise<T>,
): Promise<Result<T>> {
  return send(
    path,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    read,
  )
}

export function get<T>(
  path: string,
  read: (response: Response) => Promise<T>,
): Promise<Result<T>> {
  return send(path, { method: 'GET' }, read)
}

async function send<T>(
  path: string,
  init: RequestInit,
  read: (response: Response) => Promise<T>,
): Promise<Result<T>> {
  let response: Response
  try {
    response = await fetch(path, init)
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
