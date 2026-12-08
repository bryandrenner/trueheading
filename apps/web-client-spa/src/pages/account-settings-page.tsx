import { Button } from '@bryandrenner/ui/components/button'
import { useQuery } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { DisplayNameSetting } from '../display-name-setting.tsx'
import { useLeavePage } from '../leave-page.ts'
import { meQuery } from '../me-query.ts'
import { useSignedInUser } from '../signed-in-user.ts'

/** Where the BFF starts changing the email, at the identity host, then comes back. */
const CHANGE_EMAIL_URL = `/bff/change-email?returnUrl=${encodeURIComponent('/account')}`

/**
 * The user's account settings, which show their display name, as the API knows it, which
 * they change in place, and their email, as the BFF does, which they change at the
 * identity host.
 *
 * @param emailChanged Whether the browser has just come back from changing the email.
 */
export function AccountSettingsPage({
  emailChanged,
}: {
  emailChanged: boolean
}) {
  const intl = useIntl()
  const user = useSignedInUser()
  const me = useQuery(meQuery)
  const leavePage = useLeavePage()

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-medium">
        {intl.formatMessage({
          id: 'account.heading',
          defaultMessage: 'Account settings',
        })}
      </h1>
      {emailChanged ? (
        <p role="status">
          {intl.formatMessage(
            {
              id: 'account.emailChanged',
              defaultMessage: 'Your email is now <strong>{email}</strong>.',
            },
            {
              email: user.email,
              strong: (chunks) => <strong>{chunks}</strong>,
            },
          )}
        </p>
      ) : null}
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
        <dd className="flex items-center gap-2">
          <span>{user.email}</span>
          <Button
            variant="outline"
            size="sm"
            aria-label={intl.formatMessage({
              id: 'account.email.change',
              defaultMessage: 'Change email',
            })}
            onPress={() => {
              leavePage(CHANGE_EMAIL_URL)
            }}
          >
            {intl.formatMessage({
              id: 'account.email.changeShort',
              defaultMessage: 'Change',
            })}
          </Button>
        </dd>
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
