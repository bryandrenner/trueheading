import { Button, LinkButton } from '@bryandrenner/ui/components/button'
import { AddIcon, SignOutIcon } from '@bryandrenner/ui/components/icons'
import { useQuery } from '@tanstack/react-query'
import { createLink } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import { useLeavePage } from '../leave-page.ts'
import { meQuery } from '../me-query.ts'
import { partOfDay } from '../part-of-day.ts'
import { PRODUCT_NAME } from '../product.ts'
import { useSignedInUser } from '../signed-in-user.ts'

// So that following it stays in the SPA, and its `to` is checked against the routes.
const RouterLinkButton = createLink(LinkButton)

/**
 * What a signed-in user lands on. It greets them by their display name, for the part of
 * the day in the browser's time zone, as the API knows them, which proves the path to the API as the signed-in
 * user, through the BFF. It offers to list the team's BusinessItems, to add one, and to sign
 * out.
 */
export function LandingPage() {
  const intl = useIntl()
  const user = useSignedInUser()
  const leavePage = useLeavePage()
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
        <p role="alert">
          {intl.formatMessage({
            id: 'landing.greetingFailed',
            defaultMessage:
              "We couldn't load the greeting. Please try again in a moment.",
          })}
        </p>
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
      <RouterLinkButton to="/items">
        {intl.formatMessage({
          id: 'businessItems.list.heading',
          defaultMessage: 'Business items',
        })}
      </RouterLinkButton>
      <RouterLinkButton to="/items/new">
        <AddIcon />
        {intl.formatMessage({
          id: 'businessItems.addItem',
          defaultMessage: 'Add a business item',
        })}
      </RouterLinkButton>
      <Button
        onPress={() => {
          void me.refetch()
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
        <SignOutIcon />
        {intl.formatMessage({
          id: 'landing.signOut',
          defaultMessage: 'Sign out',
        })}
      </Button>
    </main>
  )
}
