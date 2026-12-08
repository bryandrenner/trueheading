/**
 * Calls the identity host's email change endpoints, in `EmailChangeEndpoints.cs`.
 * Reading the current email, asking for the email, and the code need the identity host's
 * own sign-in. The link works in any browser, and the status in the browser that asked.
 */

import { get, post, readNothing, type Result } from './json-api.ts'

/** Where to send the browser once the email has changed. */
export interface EmailChanged {
  returnUrl: string
}

/** What the link changed the email to, and where this browser goes next, if anywhere. */
export interface EmailChangeLinkRedeemed {
  email: string
  /**
   * Where to send the browser, or `null` when it isn't the browser that asked, which
   * goes on itself.
   */
  returnUrl: string | null
}

/** What's become of the change that this browser asked for. */
export type EmailChangeStatus =
  /** Neither the link nor the code has been used yet. */
  | { status: 'pending' }
  /** The link changed it, in another browser, and this tab goes on, to `returnUrl`. */
  | { status: 'changed'; returnUrl: string }
  /** It changed, and another tab of this browser went on. */
  | { status: 'continuedElsewhere'; email: string }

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

/** Which address the link would change the email to, without using it up. */
export function newEmailForLink(token: string): Promise<Result<string>> {
  return post('/api/email-change/link/email', { token }, async (response) => {
    const { email } = (await response.json()) as { email: string }
    return email
  })
}

/** Changes the email with the link's token, which works once, in any browser. */
export function redeemEmailChangeLink(
  token: string,
): Promise<Result<EmailChangeLinkRedeemed>> {
  return post('/api/email-change/link', { token }, async (response) => {
    const { email, returnUrl } =
      (await response.json()) as EmailChangeLinkRedeemed
    return { email, returnUrl }
  })
}

/**
 * Checks what's become of the change this browser asked for, by the cookie that the
 * request set. The first check to see it changed elsewhere goes on to the client's
 * request.
 */
export function checkEmailChange(): Promise<Result<EmailChangeStatus>> {
  return post(
    '/api/email-change/status',
    {},
    async (response) => (await response.json()) as EmailChangeStatus,
  )
}
