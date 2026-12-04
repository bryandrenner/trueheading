import { Button } from '@bryandrenner/ui/components/button'
import { useQuery } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { DisplayNameSetting } from '../display-name-setting.tsx'
import { meQuery } from '../me-query.ts'
import { useSignedInUser } from '../signed-in-user.ts'

/**
 * The user's account settings, which show their display name, as the API knows it, which
 * they change in place, and their email, as the BFF does.
 */
export function AccountSettingsPage() {
  const intl = useIntl()
  const user = useSignedInUser()
  const me = useQuery(meQuery)

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-medium">
        {intl.formatMessage({
          id: 'account.heading',
          defaultMessage: 'Account settings',
        })}
      </h1>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
        <dt className="font-medium">
          {intl.formatMessage({
            id: 'account.displayName',
            defaultMessage: 'Display name',
          })}
        </dt>
        <dd>
          {me.isError ? (
            <span role="alert">
              {intl.formatMessage({
                id: 'account.displayNameFailed',
                defaultMessage:
                  "We couldn't load your display name. Please try again in a moment.",
              })}
            </span>
          ) : me.isPending ? (
            <span role="status">
              {intl.formatMessage({
                id: 'account.displayNameLoading',
                defaultMessage: 'Loading…',
              })}
            </span>
          ) : (
            <DisplayNameSetting name={me.data.displayName} />
          )}
        </dd>
        <dt className="font-medium">
          {intl.formatMessage({ id: 'account.email', defaultMessage: 'Email' })}
        </dt>
        <dd>{user.email}</dd>
      </dl>
      {me.isError ? (
        <Button
          onPress={() => {
            void me.refetch()
          }}
        >
          {intl.formatMessage({
            id: 'account.retry',
            defaultMessage: 'Try again',
          })}
        </Button>
      ) : null}
    </main>
  )
}
