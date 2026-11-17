import { Button } from '@bryandrenner/ui/components/button'
import { useQuery } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { greetingQuery } from '../greeting-query.ts'
import { useLeavePage } from '../leave-page.ts'
import { partOfDay } from '../part-of-day.ts'
import { useSignedInUser } from '../signed-in-user.ts'

/**
 * What a signed-in user lands on. It says who's signed in, and offers to sign out. Its
 * greeting comes from the API's clock, through the BFF, to prove that path. The API
 * sends only the time, so the page words the greeting, in the browser's time zone.
 */
export function LandingPage() {
  const intl = useIntl()
  const user = useSignedInUser()
  const leavePage = useLeavePage()
  const greeting = useQuery(greetingQuery)

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-medium">
        {intl.formatMessage({
          id: 'landing.heading',
          defaultMessage: 'B2C Starter',
        })}
      </h1>
      <p>
        {intl.formatMessage(
          {
            id: 'landing.signedInAs',
            defaultMessage: 'Signed in as {email}',
          },
          { email: user.email },
        )}
      </p>
      {greeting.isError ? (
        <p role="alert">
          {intl.formatMessage({
            id: 'landing.greetingFailed',
            defaultMessage:
              "We couldn't load the greeting. Please try again in a moment.",
          })}
        </p>
      ) : (
        <p role="status">
          {greeting.isPending
            ? intl.formatMessage({
                id: 'landing.greetingLoading',
                defaultMessage: 'Loading the greeting…',
              })
            : intl.formatMessage(
                {
                  id: 'landing.greeting',
                  defaultMessage:
                    '{partOfDay, select, morning {Good morning} afternoon {Good afternoon} other {Good evening}}',
                },
                { partOfDay: partOfDay(new Date(greeting.data.serverTime)) },
              )}
        </p>
      )}
      <Button
        onPress={() => {
          void greeting.refetch()
        }}
      >
        {intl.formatMessage({
          id: 'landing.refreshGreeting',
          defaultMessage: 'Refresh the greeting',
        })}
      </Button>
      <Button
        variant="outline"
        onPress={() => {
          leavePage(user.signOutUrl)
        }}
      >
        {intl.formatMessage({
          id: 'landing.signOut',
          defaultMessage: 'Sign out',
        })}
      </Button>
    </main>
  )
}
