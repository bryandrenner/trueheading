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
  const id = await waitForMessage(request, to, nth)
  const response = await request.get(`${MAILPIT_URL}/api/v1/message/${id}`)
  expect(response.ok()).toBe(true)
  const { Text: text } = (await response.json()) as { Text: string }

  const link = /https?:\/\/\S+\/sign-in\/link#\S+/.exec(text)?.[0]
  const code = /^(\d{6})\s*$/m.exec(text)?.[1]
  expect(link, `the email's link, in:\n${text}`).toBeDefined()
  expect(code, `the email's code, in:\n${text}`).toBeDefined()
  return { link: link ?? '', code: code ?? '' }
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

// The ID of the newest email to the address, once there are `count` of them.
async function waitForMessage(
  request: APIRequestContext,
  to: string,
  count: number,
): Promise<string> {
  let id = ''
  await expect(async () => {
    const found = await findMessages(request, to)
    expect(
      found.length,
      `Mailpit has ${String(found.length)} emails to ${to}`,
    ).toBeGreaterThanOrEqual(count)
    id = found[0] ?? ''
  }).toPass()
  return id
}

// The IDs of the emails to the address, newest first.
async function findMessages(
  request: APIRequestContext,
  to: string,
): Promise<string[]> {
  const response = await request.get(`${MAILPIT_URL}/api/v1/search`, {
    params: { query: `to:"${to}"` },
  })
  expect(response.ok()).toBe(true)
  const { messages } = (await response.json()) as { messages: { ID: string }[] }
  return messages.map(({ ID }) => ID)
}
