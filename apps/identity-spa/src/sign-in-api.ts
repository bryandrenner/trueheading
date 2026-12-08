/**
 * Calls the identity host's sign-in endpoints, in `EmailSignInEndpoints.cs`.
 */

import { post, readNothing, type Result } from './json-api.ts'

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
  return post('/api/sign-in/email', { email, returnUrl }, readNothing)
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
