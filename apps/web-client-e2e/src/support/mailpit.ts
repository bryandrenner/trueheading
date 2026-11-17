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
 * @param to An address that no other test uses, so that the email is the only one.
 */
export async function readSignInEmail(
  request: APIRequestContext,
  to: string,
): Promise<SignInEmail> {
  const id = await waitForMessage(request, to)
  const response = await request.get(`${MAILPIT_URL}/api/v1/message/${id}`)
  expect(response.ok()).toBe(true)
  const { Text: text } = (await response.json()) as { Text: string }

  const link = /https?:\/\/\S+\/sign-in\/link#\S+/.exec(text)?.[0]
  const code = /^(\d{6})\s*$/m.exec(text)?.[1]
  expect(link, `the email's link, in:\n${text}`).toBeDefined()
  expect(code, `the email's code, in:\n${text}`).toBeDefined()
  return { link: link ?? '', code: code ?? '' }
}

// The ID of the newest email to the address, once there is one.
async function waitForMessage(
  request: APIRequestContext,
  to: string,
): Promise<string> {
  let id = ''
  await expect(async () => {
    const found = await findMessage(request, to)
    expect(found, `Mailpit has no email to ${to}`).toBeDefined()
    id = found ?? ''
  }).toPass()
  return id
}

// The ID of the newest email to the address, if any.
async function findMessage(
  request: APIRequestContext,
  to: string,
): Promise<string | undefined> {
  const response = await request.get(`${MAILPIT_URL}/api/v1/search`, {
    params: { query: `to:"${to}"` },
  })
  expect(response.ok()).toBe(true)
  const { messages } = (await response.json()) as { messages: { ID: string }[] }
  return messages[0]?.ID
}
