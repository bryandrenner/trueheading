import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { AccountSettingsPage } from '../account/account-settings-page.tsx'

// Where the BFF returns the browser from changing the email, through
// `UserSession.ChangeEmailPath`, with `emailChanged` once it has.
export const Route = createFileRoute('/_signed-in/account')({
  validateSearch: z.object({
    emailChanged: z
      .literal([true, 'true'])
      .transform(() => true as const)
      .optional()
      .catch(undefined),
  }),
  component: AccountSettingsRoute,
})

function AccountSettingsRoute() {
  const { emailChanged } = Route.useSearch()

  return <AccountSettingsPage emailChanged={emailChanged === true} />
}
