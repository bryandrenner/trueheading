import { createFileRoute } from '@tanstack/react-router'
import { AccountSettingsPage } from '../pages/account-settings-page.tsx'

// Where the BFF returns the browser from changing the email, through
// `UserSession.ChangeEmailPath`, with `emailChanged` once it has.
export const Route = createFileRoute('/_signed-in/account')({
  validateSearch: (search: Record<string, unknown>): { emailChanged?: true } =>
    search['emailChanged'] === true || search['emailChanged'] === 'true'
      ? { emailChanged: true }
      : {},
  component: AccountSettingsRoute,
})

function AccountSettingsRoute() {
  const { emailChanged } = Route.useSearch()

  return <AccountSettingsPage emailChanged={emailChanged === true} />
}
