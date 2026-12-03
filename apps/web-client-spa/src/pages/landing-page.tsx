import { Button } from '@bryandrenner/ui/components/button'
import { useQuery } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { meQuery } from '../me-query.ts'
import { partOfDay } from '../part-of-day.ts'
import { PRODUCT_NAME } from '../product.ts'

/**
 * What a signed-in user lands on. It greets them by their display name, for the part of
 * the day in the browser's time zone, as the API knows them, which proves the path to the API as the signed-in
 * user, through the BFF. The app shell's navigation offers the team's BusinessItems, and
 * its user menu offers to sign out, so the page doesn't repeat them.
 */
export function LandingPage() {
  const intl = useIntl()
  const me = useQuery(meQuery)

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-medium">
        {intl.formatMessage(
          { id: 'landing.heading', defaultMessage: '{productName}' },
          { productName: PRODUCT_NAME },
        )}
      </h1>
      {me.isError ? (
        <>
          <p role="alert">
            {intl.formatMessage({
              id: 'landing.greetingFailed',
              defaultMessage:
                "We couldn't load the greeting. Please try again in a moment.",
            })}
          </p>
          <Button
            onPress={() => {
              void me.refetch()
            }}
          >
            {intl.formatMessage({
              id: 'landing.retry',
              defaultMessage: 'Try again',
            })}
          </Button>
        </>
      ) : (
        <p role="status">
          {me.isPending
            ? intl.formatMessage({
                id: 'landing.greetingLoading',
                defaultMessage: 'Loading the greeting…',
              })
            : intl.formatMessage(
                {
                  id: 'landing.greeting',
                  defaultMessage:
                    '{partOfDay, select, morning {Good morning} afternoon {Good afternoon} other {Good evening}}, {name}',
                },
                {
                  partOfDay: partOfDay(new Date()),
                  name: me.data.displayName,
                },
              )}
        </p>
      )}
    </main>
  )
}
