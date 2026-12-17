import { expectNoAccessibilityViolations } from '@workspace/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { renderRoute } from './support/render-route.tsx'
import {
  ANTIFORGERY_TOKEN,
  badGateway,
  businessItems,
  calls,
  ITEM,
  JOINED,
  joinStatus,
  me,
  NOT_JOINED,
  problem,
  requestsTo,
  SIGNED_IN_USER,
  stubApi,
} from './support/stub-api.ts'

// With only the terms' newer version to accept.
const NEWER_TERMS = {
  ...JOINED,
  terms: { ...JOINED.terms, version: '2027-01-01', accepted: false },
}

/**
 * Stands in for the API of a user whose join status is `status`, until a call to join or
 * to accept answers with `answer`, which, when it succeeds, completes it.
 */
function stubJoining(
  status = NOT_JOINED,
  answer: () => Response = () => new Response(null, { status: 204 }),
) {
  let current = status
  const respond = () => {
    const response = answer()
    if (response.ok) {
      current = JOINED
    }
    return response
  }
  return stubApi({
    'GET /api/internal/join': () => joinStatus(current),
    'GET /api/internal/me': () => me(),
    'POST /api/internal/join': respond,
    'POST /api/internal/legal-acceptances': respond,
  })
}

describe('the join step', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('stands in for the landing view until the user has joined', async () => {
    const fetch = stubJoining()

    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('heading', { name: 'Join B2C Starter' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('heading', { name: 'B2C Starter' }))
      .not.toBeInTheDocument()
    // Only the join status, which the join step asks for again if it mounts after the
    // route's answer has gone stale, as on a slow run.
    expect(new Set(calls(fetch))).toEqual(new Set(['GET /api/internal/join']))
  })

  it('lets the user sign out, but offers nothing else until they’ve joined', async () => {
    stubJoining()
    const { leavePage, screen } = await renderRoute('/')
    await expect
      .element(screen.getByRole('heading', { name: 'Join B2C Starter' }))
      .toBeVisible()

    await expect.element(screen.getByRole('navigation')).not.toBeInTheDocument()
    await expect
      .element(screen.getByRole('button', { name: /navigation/ }))
      .not.toBeInTheDocument()
    // By their email, since the API knows no display name for them yet.
    await screen
      .getByRole('button', { name: `Account: ${SIGNED_IN_USER.email}` })
      .click()
    await expect
      .element(page.getByRole('menuitem', { name: 'Account settings' }))
      .not.toBeInTheDocument()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()

    expect(leavePage).toHaveBeenCalledWith(SIGNED_IN_USER.signOutUrl)
  })

  it('asks for a name, the age attestation, and both acceptances', async () => {
    stubJoining()

    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('textbox', { name: 'Your name' }))
      .toBeVisible()
    await expect
      .element(
        screen.getByRole('checkbox', { name: 'I’m at least 18 years old' }),
      )
      .not.toBeChecked()
    await expect
      .element(
        screen.getByRole('checkbox', { name: 'I accept the terms of service' }),
      )
      .not.toBeChecked()
    await expect
      .element(
        screen.getByRole('checkbox', { name: 'I accept the privacy policy' }),
      )
      .not.toBeChecked()
  })

  it('links to each document, in a new tab', async () => {
    stubJoining()

    const { screen } = await renderRoute('/')

    const terms = screen.getByRole('link', {
      name: 'Read the terms of service',
    })
    await expect.element(terms).toHaveAttribute('href', NOT_JOINED.terms.url)
    await expect.element(terms).toHaveAttribute('target', '_blank')
    await expect
      .element(screen.getByRole('link', { name: 'Read the privacy policy' }))
      .toHaveAttribute('href', NOT_JOINED.privacyPolicy.url)
  })

  it('joins with what the user gave, and the versions they read, then greets them', async () => {
    const fetch = stubJoining(NOT_JOINED, () =>
      Response.json(
        { subject: 'the-subject', email: null, displayName: 'Ada' },
        { status: 201 },
      ),
    )
    const { screen } = await renderRoute('/')

    await screen.getByRole('textbox', { name: 'Your name' }).fill('Ada')
    await check(screen, 'I’m at least 18 years old')
    await check(screen, 'I accept the terms of service')
    await check(screen, 'I accept the privacy policy')
    await screen.getByRole('button', { name: 'Join' }).click()

    await expect
      .element(screen.getByText(/^Good (morning|afternoon|evening), Ada$/))
      .toBeVisible()
    const [joined] = requestsTo(fetch, 'POST /api/internal/join')
    expect(joined?.headers.get('X-XSRF-TOKEN')).toBe(ANTIFORGERY_TOKEN)
    expect(await joined?.json()).toEqual({
      displayName: 'Ada',
      attestsMinimumAge: true,
      termsVersion: NOT_JOINED.terms.version,
      privacyPolicyVersion: NOT_JOINED.privacyPolicy.version,
    })
  })

  it('sends nothing until the user attests their age, saying why', async () => {
    const fetch = stubJoining()
    const { screen } = await renderRoute('/')

    await screen.getByRole('textbox', { name: 'Your name' }).fill('Ada')
    await check(screen, 'I accept the terms of service')
    await check(screen, 'I accept the privacy policy')
    await screen.getByRole('button', { name: 'Join' }).click()

    const attestation = screen.getByRole('checkbox', {
      name: 'I’m at least 18 years old',
    })
    await expect.element(attestation).toHaveAttribute('aria-invalid', 'true')
    await expect
      .element(attestation)
      .toHaveAccessibleDescription(
        'You must be at least 18 to use B2C Starter.',
      )
    expect(requestsTo(fetch, 'POST /api/internal/join')).toEqual([])
  })

  it('shows the API’s refusal of the name on its field', async () => {
    stubJoining(NOT_JOINED, () =>
      problem(400, 'badRequest', {
        errors: { displayName: ['Enter a name.'] },
      }),
    )
    const { screen } = await renderRoute('/')

    await fillInEverything(screen, '  ')

    await expect
      .element(screen.getByRole('textbox', { name: 'Your name' }))
      .toHaveAccessibleDescription(
        /Enter a name of 1 to 100 characters, on one line\./,
      )
    await expect
      .element(screen.getByRole('textbox', { name: 'Your name' }))
      .toHaveFocus()
  })

  it('alerts the user, and shows the new version, when a document changed while they read it', async () => {
    let status = NOT_JOINED
    const fetch = stubApi({
      'GET /api/internal/join': () => joinStatus(status),
      'POST /api/internal/join': () => {
        status = {
          ...NOT_JOINED,
          terms: { ...NOT_JOINED.terms, version: '2027-01-01' },
        }
        return problem(409, 'legalDocumentsChanged')
      },
    })
    const { screen } = await renderRoute('/')

    await fillInEverything(screen)

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'The terms or the privacy policy changed while you were reading. Read the new version, then accept it.',
      )
    await expect
      .poll(() =>
        calls(fetch).filter((call) => call === 'GET /api/internal/join'),
      )
      .toHaveLength(2)
  })

  it('alerts the user when they seem to be offline', async () => {
    stubApi({
      'GET /api/internal/join': () => joinStatus(NOT_JOINED),
      'POST /api/internal/join': () =>
        Promise.reject(new TypeError('Failed to fetch')),
    })
    const { screen } = await renderRoute('/')

    await fillInEverything(screen)

    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        'You seem to be offline. Check your connection, and try again.',
      )
  })

  it('asks a user who has joined to accept only a newer version, then lets them continue', async () => {
    const fetch = stubJoining(NEWER_TERMS)
    const { screen } = await renderRoute('/')

    await expect
      .element(screen.getByRole('heading', { name: 'We’ve updated our terms' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('textbox', { name: 'Your name' }))
      .not.toBeInTheDocument()
    await expect
      .element(
        screen.getByRole('checkbox', { name: 'I accept the privacy policy' }),
      )
      .not.toBeInTheDocument()

    await check(screen, 'I accept the terms of service')
    await screen.getByRole('button', { name: 'Continue' }).click()

    await expect
      .element(screen.getByText(/^Good (morning|afternoon|evening), Ada$/))
      .toBeVisible()
    const [accepted] = requestsTo(fetch, 'POST /api/internal/legal-acceptances')
    expect(await accepted?.json()).toEqual({
      termsVersion: '2027-01-01',
      privacyPolicyVersion: null,
    })
  })

  it('keeps a page that calls the API from doing so until the user has joined, then shows it', async () => {
    const fetch = stubApi({
      'GET /api/internal/join': () =>
        joinStatus(
          requestsTo(fetch, 'POST /api/internal/join').length > 0
            ? JOINED
            : NOT_JOINED,
        ),
      'POST /api/internal/join': () => me(),
      'GET /api/business-items': () => businessItems(ITEM),
    })
    const { screen } = await renderRoute('/business-items/widget-1')
    await expect
      .element(screen.getByRole('heading', { name: 'Join B2C Starter' }))
      .toBeVisible()
    expect(requestsTo(fetch, 'GET /api/business-items')).toEqual([])

    await fillInEverything(screen, 'Ada')

    await expect
      .element(screen.getByRole('heading', { name: ITEM.name }))
      .toBeVisible()
  })

  it('lets the user sign out when the API can’t say whether they’ve joined', async () => {
    stubApi({ 'GET /api/internal/join': badGateway })
    const { leavePage, screen } = await renderRoute('/')
    await expect.element(screen.getByRole('alert')).toBeVisible()
    await expectNoAccessibilityViolations(screen.container)

    await screen
      .getByRole('button', { name: `Account: ${SIGNED_IN_USER.email}` })
      .click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()

    expect(leavePage).toHaveBeenCalledWith(SIGNED_IN_USER.signOutUrl)
  })

  it('alerts the user, and tries again when asked, when the API fails', async () => {
    let respond = badGateway
    stubApi({
      'GET /api/internal/join': () => respond(),
      'GET /api/internal/me': () => me(),
    })
    const { screen } = await renderRoute('/')
    await expect
      .element(screen.getByRole('alert'))
      .toHaveTextContent(
        "We couldn't load this page. Please try again in a moment.",
      )

    respond = () => joinStatus()
    await screen.getByRole('button', { name: 'Try again' }).click()

    await expect
      .element(screen.getByRole('heading', { name: 'B2C Starter' }))
      .toBeVisible()
  })

  it('has no accessibility violations', async () => {
    stubJoining()
    const { screen } = await renderRoute('/')
    await expect
      .element(screen.getByRole('heading', { name: 'Join B2C Starter' }))
      .toBeVisible()

    await expectNoAccessibilityViolations(screen.container)
  })

  it('has no accessibility violations once a field is refused', async () => {
    stubJoining()
    const { screen } = await renderRoute('/')

    await screen.getByRole('button', { name: 'Join' }).click()
    await expect
      .element(screen.getByRole('textbox', { name: 'Your name' }))
      .toHaveAttribute('aria-invalid', 'true')

    await expectNoAccessibilityViolations(screen.container)
  })

  it('has no accessibility violations when asking for a newer version', async () => {
    stubJoining(NEWER_TERMS)
    const { screen } = await renderRoute('/')
    await expect
      .element(screen.getByRole('heading', { name: 'We’ve updated our terms' }))
      .toBeVisible()

    await expectNoAccessibilityViolations(screen.container)
  })
})

// By its label, as a person does, since React Aria hides the box's input beneath it.
async function check(
  screen: Awaited<ReturnType<typeof renderRoute>>['screen'],
  label: string,
) {
  await screen.getByText(label, { exact: true }).click()
}

async function fillInEverything(
  screen: Awaited<ReturnType<typeof renderRoute>>['screen'],
  name = 'Ada',
) {
  await screen.getByRole('textbox', { name: 'Your name' }).fill(name)
  await check(screen, 'I’m at least 18 years old')
  await check(screen, 'I accept the terms of service')
  await check(screen, 'I accept the privacy policy')
  await screen.getByRole('button', { name: 'Join' }).click()
}
