import { expectNoAccessibilityViolations } from '@workspace/browser-testing/accessibility'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { renderRoute } from './support/render-route.tsx'
import {
  ANTIFORGERY_TOKEN,
  badGateway,
  CALLER,
  calls,
  me,
  problem,
  requestsTo,
  SIGNED_IN_USER,
  stubApi,
} from './support/stub-api.ts'

const PUT_DISPLAY_NAME = 'PUT /api/internal/me/display-name'
const CHANGED_EMAIL = 'changed@example.test'
const REFUSAL = 'Enter a name of 1 to 100 characters, on one line.'

// The API answers with the caller, by the name it stored, which it answers with from then
// on.
function savesDisplayName() {
  let caller = CALLER
  return stubApi({
    'GET /api/internal/me': () => me(caller),
    [PUT_DISPLAY_NAME]: async (request) => {
      // A clone, so that the test can read what was sent too.
      const { displayName } = (await request.clone().json()) as {
        displayName: string
      }
      caller = { ...CALLER, displayName: displayName.trim() }
      return me(caller)
    },
  })
}

// The BFF's session has the old email until a call to the API refreshes its tokens, as
// after a change of email in another browser, and the new one after.
function userWithEmailChangedAfterFirstLoad() {
  let loads = 0
  return () =>
    Response.json(
      loads++ === 0
        ? SIGNED_IN_USER
        : { ...SIGNED_IN_USER, email: CHANGED_EMAIL },
    )
}

async function startEditing(
  screen: Awaited<ReturnType<typeof renderRoute>>['screen'],
) {
  await screen.getByRole('button', { name: 'Edit display name' }).click()
  return screen.getByRole('textbox', { name: 'Display name' })
}

// Outside `screen`, since React Aria portals it to the document's body.
function leaveDialog() {
  return page.getByRole('alertdialog', { name: 'Leave without saving?' })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('account settings', () => {
  it('show the user’s display name and email', async () => {
    stubApi()
    const { screen } = await renderRoute('/account')

    await expect
      .element(screen.getByRole('main').getByText(CALLER.displayName))
      .toBeVisible()
    await expect
      .element(screen.getByRole('main').getByText(SIGNED_IN_USER.email))
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)
  })

  it('show the email that the BFF has once the API has been called', async () => {
    stubApi({}, userWithEmailChangedAfterFirstLoad())
    const { screen } = await renderRoute('/account')

    await expect
      .element(screen.getByRole('main').getByText(CHANGED_EMAIL))
      .toBeVisible()
    await expect
      .element(screen.getByRole('main').getByText(SIGNED_IN_USER.email))
      .not.toBeInTheDocument()
    await expectNoAccessibilityViolations(screen.container)
  })

  it('say when the display name can’t be loaded, and try again', async () => {
    let respond = badGateway
    stubApi({ 'GET /api/internal/me': () => respond() })
    const { screen } = await renderRoute('/account')

    await expect
      .element(
        screen
          .getByRole('alert')
          .getByText(
            "We couldn't load your display name. Please try again in a moment.",
          ),
      )
      .toBeVisible()
    await expectNoAccessibilityViolations(screen.container)

    respond = () => me()
    await screen.getByRole('button', { name: 'Try again' }).click()

    await expect
      .element(screen.getByRole('main').getByText(CALLER.displayName))
      .toBeVisible()
  })

  it('send the browser to change the email at the identity host', async () => {
    stubApi()
    const { leavePage, screen } = await renderRoute('/account')

    await screen.getByRole('button', { name: 'Change email' }).click()

    expect(leavePage).toHaveBeenCalledWith(
      '/bff/change-email?returnUrl=%2Faccount',
    )
  })

  // The second is quoted, so TanStack Router reads it as text, rather than a boolean.
  it.each(['/account?emailChanged=true', '/account?emailChanged="true"'])(
    'say that the email changed, once it has, at %s',
    async (path) => {
      stubApi()
      const { screen } = await renderRoute(path)

      await expect
        .element(screen.getByRole('status'))
        .toHaveTextContent(`Your email is now ${SIGNED_IN_USER.email}.`)
      await expectNoAccessibilityViolations(screen.container)
    },
  )

  it.each([
    '/account',
    '/account?emailChanged=false',
    '/account?emailChanged=1',
  ])('say nothing about the email, unless it changed, at %s', async (path) => {
    stubApi()
    const { screen } = await renderRoute(path)

    await expect
      .element(screen.getByRole('main').getByText(CALLER.displayName))
      .toBeVisible()
    expect(screen.getByText(/Your email is now/).query()).toBeNull()
  })

  describe('editing the display name in place', () => {
    it('open a field that holds the name, with Save and Cancel', async () => {
      stubApi()
      const { screen } = await renderRoute('/account')

      const field = await startEditing(screen)

      await expect.element(field).toHaveValue(CALLER.displayName)
      await expect.element(field).toHaveFocus()
      await expect
        .element(screen.getByRole('button', { name: 'Save' }))
        .toBeVisible()
      await expect
        .element(screen.getByRole('button', { name: 'Cancel' }))
        .toBeVisible()
      await expectNoAccessibilityViolations(screen.container)
    })

    it('save the name, show it in place, and use it at once in the user menu and the greeting', async () => {
      const fetch = savesDisplayName()
      const { router, screen } = await renderRoute('/account')

      const field = await startEditing(screen)
      await field.fill('  Countess of Lovelace  ')
      await screen.getByRole('button', { name: 'Save' }).click()

      await expect
        .element(screen.getByRole('main').getByText('Countess of Lovelace'))
        .toBeVisible()
      await expect
        .element(screen.getByRole('button', { name: 'Edit display name' }))
        .toHaveFocus()
      await expect
        .element(
          screen.getByRole('button', { name: 'Account: Countess of Lovelace' }),
        )
        .toBeVisible()
      const [saved] = requestsTo(fetch, PUT_DISPLAY_NAME)
      expect(saved?.headers.get('X-XSRF-TOKEN')).toBe(ANTIFORGERY_TOKEN)
      expect(await saved?.json()).toEqual({
        displayName: '  Countess of Lovelace  ',
      })
      // From what the save answered, rather than by asking again.
      expect(
        calls(fetch).filter((call) => call === 'GET /api/internal/me'),
      ).toHaveLength(1)
      await expectNoAccessibilityViolations(screen.container)

      await router.navigate({ to: '/' })

      await expect
        .element(
          screen.getByText(
            /^Good (morning|afternoon|evening), Countess of Lovelace$/,
          ),
        )
        .toBeVisible()
    })

    it.each([[''], ['   ']])(
      'refuse %j by its field, with joining’s message, without saving',
      async (name) => {
        const fetch = savesDisplayName()
        const { screen } = await renderRoute('/account')

        const field = await startEditing(screen)
        await field.fill(name)
        await screen.getByRole('button', { name: 'Save' }).click()

        await expect.element(field).toHaveAccessibleDescription(REFUSAL)
        await expect.element(field).toHaveFocus()
        expect(requestsTo(fetch, PUT_DISPLAY_NAME)).toEqual([])
        await expectNoAccessibilityViolations(screen.container)
      },
    )

    it('show the API’s refusal on the field', async () => {
      stubApi({
        [PUT_DISPLAY_NAME]: () =>
          problem(400, 'badRequest', {
            errors: { displayName: ['Enter a name.'] },
            errorCodes: { displayName: ['invalid'] },
          }),
      })
      const { screen } = await renderRoute('/account')

      const field = await startEditing(screen)
      await field.fill('Countess')
      await screen.getByRole('button', { name: 'Save' }).click()

      await expect.element(field).toHaveAccessibleDescription(REFUSAL)
      await expect.element(field).toHaveFocus()
    })

    // What the API refused may be acceptable by now.
    it.each([
      ['as it was', 'Countess'],
      ['changed', 'Countess of Lovelace'],
    ])('save what the API refused, tried again %s', async (_, retried) => {
      let refuse = true
      const fetch = stubApi({
        [PUT_DISPLAY_NAME]: () =>
          refuse
            ? problem(400, 'badRequest', {
                errors: { displayName: ['Enter a name.'] },
              })
            : me({ ...CALLER, displayName: retried }),
      })
      const { screen } = await renderRoute('/account')
      const field = await startEditing(screen)
      await field.fill('Countess')
      await screen.getByRole('button', { name: 'Save' }).click()
      await expect.element(field).toHaveAccessibleDescription(REFUSAL)

      refuse = false
      await field.fill(retried)
      await screen.getByRole('button', { name: 'Save' }).click()

      await expect
        .element(screen.getByRole('main').getByText(retried))
        .toBeVisible()
      expect(requestsTo(fetch, PUT_DISPLAY_NAME)).toHaveLength(2)
    })

    it('save at once, once the user corrects the field', async () => {
      const fetch = savesDisplayName()
      const { screen } = await renderRoute('/account')
      const field = await startEditing(screen)
      await field.fill('')
      await screen.getByRole('button', { name: 'Save' }).click()
      await expect.element(field).toHaveAccessibleDescription(REFUSAL)

      await field.fill('Countess')
      await screen.getByRole('button', { name: 'Save' }).click({ delay: 100 })

      await expect
        .element(screen.getByRole('main').getByText('Countess'))
        .toBeVisible()
      expect(requestsTo(fetch, PUT_DISPLAY_NAME)).toHaveLength(1)
    })

    it('take at most 100 characters', async () => {
      stubApi()
      const { screen } = await renderRoute('/account')

      const field = await startEditing(screen)

      await expect.element(field).toHaveAttribute('maxlength', '100')
    })

    it('put back the saved name on Cancel', async () => {
      const fetch = savesDisplayName()
      const { screen } = await renderRoute('/account')

      const field = await startEditing(screen)
      await field.fill('Countess')
      await screen.getByRole('button', { name: 'Cancel' }).click()

      await expect
        .element(screen.getByRole('main').getByText(CALLER.displayName))
        .toBeVisible()
      await expect
        .element(screen.getByRole('button', { name: 'Edit display name' }))
        .toHaveFocus()
      expect(requestsTo(fetch, PUT_DISPLAY_NAME)).toEqual([])
    })

    // The field says what's wrong as it loses the focus, which mustn't move the button
    // from under the pointer.
    it('cancel at once, though the field was cleared', async () => {
      stubApi()
      const { screen } = await renderRoute('/account')

      const field = await startEditing(screen)
      await field.fill('')
      await screen.getByRole('button', { name: 'Cancel' }).click({ delay: 100 })

      await expect
        .element(screen.getByRole('main').getByText(CALLER.displayName))
        .toBeVisible()
    })

    it('say when saving fails, and keep the edit', async () => {
      stubApi({ [PUT_DISPLAY_NAME]: () => badGateway() })
      const { screen } = await renderRoute('/account')

      const field = await startEditing(screen)
      await field.fill('Countess')
      await screen.getByRole('button', { name: 'Save' }).click()

      await expect
        .element(screen.getByRole('alert'))
        .toHaveTextContent('Something went wrong. Try again in a few minutes.')
      await expect.element(field).toHaveValue('Countess')
      await expectNoAccessibilityViolations(screen.container)
    })

    it('ask before leaving with unsaved edits', async () => {
      stubApi()
      const { router, screen } = await renderRoute('/account')

      const field = await startEditing(screen)
      await field.fill('Countess')
      void router.navigate({ to: '/' })

      const dialog = leaveDialog()
      await expect.element(dialog).toBeVisible()
      await userEvent.keyboard('{Escape}')
      await expect.element(dialog).not.toBeInTheDocument()
      expect(router.state.location.pathname).toBe('/account')
      await expect.element(field).toHaveValue('Countess')
    })

    it('leave without asking when nothing was edited', async () => {
      stubApi()
      const { router, screen } = await renderRoute('/account')

      await startEditing(screen)
      await router.navigate({ to: '/' })

      expect(router.state.location.pathname).toBe('/')
      expect(leaveDialog().all()).toHaveLength(0)
    })
  })
})
