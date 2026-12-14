import {
  AppNav,
  AppNavLink,
  AppShell,
  BrandLink,
} from '@bryandrenner/ui/components/app-shell'
import { BusinessItemsIcon, HomeIcon } from '@bryandrenner/ui/components/icons'
import { useQuery } from '@tanstack/react-query'
import { createLink } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { meQuery } from '../account/me-query.ts'
import { useSignedInUser } from '../account/signed-in-user.ts'
import { useUserReloadedAfterMe } from '../account/user-query.ts'
import { businessItemMessages } from '../business-items/business-item-messages.ts'
import { PRODUCT_NAME } from '../product.ts'
import { UserMenu } from './user-menu.tsx'
import { WebClientFooter } from './web-client-footer.tsx'

// So that following them stays in the SPA, their `to` is checked against the routes, and
// the router marks the current page's.
const RouterAppNavLink = createLink(AppNavLink)
const RouterBrandLink = createLink(BrandLink)

/**
 * The web client's frame around each signed-in page: its name, its navigation, the
 * user's menu, and its footer.
 *
 * @param joining Whether the user is still joining, until which there's nothing to
 * navigate to, and no account settings. The API knows no display name for them yet,
 * so the menu calls them by their email.
 */
export function WebClientShell({
  joining = false,
  children,
}: {
  joining?: boolean
  children: ReactNode
}) {
  const intl = useIntl()

  return (
    <AppShell
      labels={{
        skipToContent: intl.formatMessage({
          id: 'shell.skipToContent',
          defaultMessage: 'Skip to content',
        }),
        navigation: intl.formatMessage({
          id: 'shell.navigation',
          defaultMessage: 'Main',
        }),
        showNavigation: intl.formatMessage({
          id: 'shell.showNavigation',
          defaultMessage: 'Show navigation',
        }),
        collapseNavigation: intl.formatMessage({
          id: 'shell.collapseNavigation',
          defaultMessage: 'Collapse navigation',
        }),
        expandNavigation: intl.formatMessage({
          id: 'shell.expandNavigation',
          defaultMessage: 'Expand navigation',
        }),
        closeNavigation: intl.formatMessage({
          id: 'shell.closeNavigation',
          defaultMessage: 'Close navigation',
        }),
      }}
      brand={<RouterBrandLink to="/">{PRODUCT_NAME}</RouterBrandLink>}
      {...(joining ? {} : { nav: <Navigation /> })}
      userMenu={joining ? <JoiningUserMenu /> : <UserMenuWithDisplayName />}
      footer={<WebClientFooter />}
    >
      {children}
    </AppShell>
  )
}

/**
 * Each area of the web client. A new one, such as a new entity's list, gets a link
 * here.
 */
function Navigation() {
  const intl = useIntl()

  return (
    <AppNav>
      <RouterAppNavLink
        to="/"
        activeOptions={{ exact: true }}
        icon={<HomeIcon />}
        label={intl.formatMessage({ id: 'shell.home', defaultMessage: 'Home' })}
      />
      <RouterAppNavLink
        to="/business-items"
        icon={<BusinessItemsIcon />}
        label={intl.formatMessage(businessItemMessages.listHeading)}
      />
    </AppNav>
  )
}

// By their display name, once the API has given it, and by their email until then, or
// if it can't. It's on each of a joined user's pages, so it keeps their email, here and in
// account settings, as the BFF's session has it.
function UserMenuWithDisplayName() {
  const user = useSignedInUser()
  const me = useQuery(meQuery)
  useUserReloadedAfterMe()
  return (
    <UserMenu name={me.data?.displayName ?? user.email} withAccountSettings />
  )
}

function JoiningUserMenu() {
  const user = useSignedInUser()
  return <UserMenu name={user.email} withAccountSettings={false} />
}
