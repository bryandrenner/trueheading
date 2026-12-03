import { createFileRoute } from '@tanstack/react-router'
import { AccountSettingsPage } from '../pages/account-settings-page.tsx'

export const Route = createFileRoute('/_signed-in/account')({
  component: AccountSettingsPage,
})
