/**
 * Calls the identity host's email change endpoints, in `EmailChangeEndpoints.cs`, each of
 * which needs the identity host's own sign-in.
 */

import { get, post, readNothing, type Result } from './json-api.ts'

/** Where to send the browser once the email has changed. */
export interface EmailChanged {
  returnUrl: string
}

/** The signed-in identity's email, or a `signedOut` problem. */
export function currentEmail(): Promise<Result<string>> {
  return get('/api/email-change/current', async (response) => {
    const { email } = (await response.json()) as { email: string }
    return email
  })
}

/**
 * Asks for an email with a code at the new address, which supersedes any sent before.
 * It sets the cookie that the code needs, in this browser.
 *
 * @param returnUrl Where to go once the email has changed, such as a client's
 * authorization request. The identity host ignores one that isn't local.
 */
export function requestEmailChangeEmail(
  email: string,
  returnUrl: string,
): Promise<Result<undefined>> {
  return post('/api/email-change/email', { email, returnUrl }, readNothing)
}

/** Changes the email with the code, if this is the browser that asked for it. */
export function redeemEmailChangeCode(
  code: string,
): Promise<Result<EmailChanged>> {
  return post('/api/email-change/code', { code }, async (response) => {
    const { returnUrl } = (await response.json()) as EmailChanged
    return { returnUrl }
  })
}
