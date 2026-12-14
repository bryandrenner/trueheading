import type { IntlShape } from 'react-intl'

/** What the API, or the BFF, refused a call with, from its problem details. */
export interface Problem {
  status: number
  /** A stable code, such as `joinRequired`, or `networkError` when nothing answered. */
  code: string
  /** The fields that were refused, by name, such as `displayName`. */
  errors?: Record<string, string[]>
  /**
   * What's wrong with each field in `errors`, as stable codes, such as `taken`, for the
   * operations that say, so that a page words each in the user's language.
   */
  errorCodes?: Record<string, string[]>
}

export type Result<T = unknown> =
  { ok: true; data: T } | { ok: false; problem: Problem }

/**
 * Calls the API through `call`, such as an `internalApi` method, and says whether it
 * succeeded, with what it answered, or what it was refused with, rather than throwing,
 * so that a page can show a refusal by its `code`.
 */
export async function attempt<T>(
  call: () => Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<Result<T>> {
  let outcome: { data?: T; error?: unknown; response: Response }
  try {
    outcome = await call()
  } catch {
    // Only when nothing answered, such as when the browser is offline, or the BFF gave
    // no antiforgery token.
    return { ok: false, problem: { status: 0, code: 'networkError' } }
  }

  const { data, error, response } = outcome
  return response.ok
    ? { ok: true, data: data as T }
    : { ok: false, problem: problemOf(response, error) }
}

// Something other than the API, such as a proxy, may answer without a problem, so the
// status alone stands in for one.
function problemOf(response: Response, body: unknown): Problem {
  const isProblem = response.headers
    .get('Content-Type')
    ?.startsWith('application/problem+json')
  if (isProblem !== true || typeof body !== 'object' || body === null) {
    return { status: response.status, code: 'serverError' }
  }

  const problem = body as Partial<Problem>
  return {
    status: response.status,
    code: problem.code ?? 'serverError',
    ...(problem.errors === undefined ? {} : { errors: problem.errors }),
    ...(problem.errorCodes === undefined
      ? {}
      : { errorCodes: problem.errorCodes }),
  }
}

/**
 * What to tell the user about a problem that isn't any one field's, by its `code`,
 * rather than its English `title`, so that the message can be translated.
 */
export function problemMessage(intl: IntlShape, problem: Problem): string {
  switch (problem.code) {
    case 'legalDocumentsChanged':
      return intl.formatMessage({
        id: 'errors.legalDocumentsChanged',
        defaultMessage:
          'The terms or the privacy policy changed while you were reading. Read the new version, then accept it.',
      })
    case 'preconditionFailed':
      return intl.formatMessage({
        id: 'errors.preconditionFailed',
        defaultMessage:
          'This business item changed after you started editing it, and we couldn’t load the newer version, so your changes weren’t saved. Try saving again in a moment.',
      })
    case 'inTrash':
      return intl.formatMessage({
        id: 'errors.inTrash',
        defaultMessage:
          'This business item is in the trash, so it can’t be changed. Restore it first.',
      })
    case 'notInTrash':
      return intl.formatMessage({
        id: 'errors.notInTrash',
        defaultMessage: 'This business item isn’t in the trash anymore.',
      })
    case 'networkError':
      return intl.formatMessage({
        id: 'errors.networkError',
        defaultMessage:
          'You seem to be offline. Check your connection, and try again.',
      })
    default:
      return intl.formatMessage({
        id: 'errors.unexpected',
        defaultMessage: 'Something went wrong. Try again in a few minutes.',
      })
  }
}
