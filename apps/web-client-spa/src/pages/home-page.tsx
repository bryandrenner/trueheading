import { Button } from '@bryandrenner/ui/components/button'
import { useQuery } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { greetingQuery } from '../greeting-query.ts'
import { partOfDay } from '../part-of-day.ts'

/**
 * The placeholder page. Its greeting comes from the API's clock, through the BFF, to
 * prove that path. The API sends only the time, so the page words the greeting, in the
 * browser's time zone.
 */
export function HomePage() {
  const intl = useIntl()
  const greeting = useQuery(greetingQuery)

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-medium">
        {intl.formatMessage({
          id: 'home.heading',
          defaultMessage: 'B2C Starter',
        })}
      </h1>
      {greeting.isError ? (
        <p role="alert">
          {intl.formatMessage({
            id: 'home.greetingFailed',
            defaultMessage:
              "We couldn't load the greeting. Please try again in a moment.",
          })}
        </p>
      ) : (
        <p role="status">
          {greeting.isPending
            ? intl.formatMessage({
                id: 'home.greetingLoading',
                defaultMessage: 'Loading the greeting…',
              })
            : intl.formatMessage(
                {
                  id: 'home.greeting',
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
          id: 'home.refreshGreeting',
          defaultMessage: 'Refresh the greeting',
        })}
      </Button>
    </main>
  )
}
