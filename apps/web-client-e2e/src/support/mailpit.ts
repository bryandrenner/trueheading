import { type APIRequestContext, expect } from '@playwright/test'
import { MAILPIT_URL } from './system.ts'

/** What the sign-in email holds: a link and a code, either of which signs in. */
export interface SignInEmail {
  link: string
  code: string
}

/**
 * Waits until Mailpit has the sign-in email sent to the address, then reads its link
 * and code from its plain text, through Mailpit's API.
 *
 * @param to An address that no other test uses, so that its emails are the test's own.
 * @param nth Which of the emails to the address to wait for, counting from 1, such as 2
 * for the second time the test signs in. It reads the newest once there are that many.
 */
export async function readSignInEmail(
  request: APIRequestContext,
  to: string,
  nth = 1,
): Promise<SignInEmail> {
  const text = await readText(request, to, nth)

  const link = /https?:\/\/\S+\/sign-in\/link#\S+/.exec(text)?.[0]
  expect(link, `the email's link, in:\n${text}`).toBeDefined()
  return { link: link ?? '', code: codeIn(text) }
}

/** What the email change email holds: a link and a code, either of which changes it. */
export interface EmailChangeEmail {
  link: string
  code: string
}

/**
 * Waits until Mailpit has the email that proves a new address for an email change, then
 * reads its link and code from its plain text.
 *
 * @param to The new address, which no other test uses.
 * @param nth Which of the emails to the address to wait for, counting from 1.
 */
export async function readEmailChangeEmail(
  request: APIRequestContext,
  to: string,
  nth = 1,
): Promise<EmailChangeEmail> {
  const text = await readText(request, to, nth)

  const link = /https?:\/\/\S+\/change-email\/link#\S+/.exec(text)?.[0]
  expect(link, `the email's link, in:\n${text}`).toBeDefined()
  return { link: link ?? '', code: codeIn(text) }
}

/**
 * Waits until Mailpit has the notice, to an old address, that its email changed, then
 * returns its plain text. It's found by its subject too, since the address had other
 * emails, such as to sign up.
 *
 * @param to The old address, which no other test uses.
 */
export async function readEmailChangedNotice(
  request: APIRequestContext,
  to: string,
): Promise<string> {
  return readText(
    request,
    to,
    1,
    'subject:"Your B2C Starter email was changed"',
  )
}

/**
 * How many emails Mailpit has to the address, so that a test that signs in as an
 * address that others may use too, such as a demo user's, can wait for one more.
 */
export async function countEmails(
  request: APIRequestContext,
  to: string,
): Promise<number> {
  return (await findMessages(request, to)).length
}

// The plain text of the newest email to the address, and matching the further search
// terms, if any, once there are `nth` of them.
async function readText(
  request: APIRequestContext,
  to: string,
  nth: number,
  terms = '',
): Promise<string> {
  const id = await waitForMessage(request, to, nth, terms)
  const response = await request.get(`${MAILPIT_URL}/api/v1/message/${id}`)
  expect(response.ok()).toBe(true)
  const { Text: text } = (await response.json()) as { Text: string }
  return text
}

// The 6-digit code, on a line of its own.
function codeIn(text: string): string {
  const code = /^(\d{6})\s*$/m.exec(text)?.[1]
  expect(code, `the email's code, in:\n${text}`).toBeDefined()
  return code ?? ''
}

// The ID of the newest email to the address, and matching the further search terms, once
// there are `count` of them.
async function waitForMessage(
  request: APIRequestContext,
  to: string,
  count: number,
  terms: string,
): Promise<string> {
  let id = ''
  await expect(async () => {
    const found = await findMessages(request, to, terms)
    expect(
      found.length,
      `Mailpit has ${String(found.length)} emails to ${to}`,
    ).toBeGreaterThanOrEqual(count)
    id = found[0] ?? ''
  }).toPass()
  return id
}

// The IDs of the emails to the address, and matching the further search terms, newest
// first.
async function findMessages(
  request: APIRequestContext,
  to: string,
  terms = '',
): Promise<string[]> {
  const response = await request.get(`${MAILPIT_URL}/api/v1/search`, {
    params: { query: `to:"${to}" ${terms}`.trim() },
  })
  expect(response.ok()).toBe(true)
  const { messages } = (await response.json()) as { messages: { ID: string }[] }
  return messages.map(({ ID }) => ID)
}
