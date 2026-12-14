import { Button } from '@bryandrenner/ui/components/button'
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@bryandrenner/ui/components/dropdown-menu'
import {
  AccountIcon,
  AccountSettingsIcon,
  SignOutIcon,
} from '@bryandrenner/ui/components/icons'
import {
  COLOR_SCHEMES,
  type ColorScheme,
  useColorScheme,
} from '@bryandrenner/ui/lib/color-scheme'
import { useNavigate } from '@tanstack/react-router'
import { type IntlShape, useIntl } from 'react-intl'
import { useSignedInUser } from '../account/signed-in-user.ts'
import { useLeavePage } from '../leave-page.ts'

/**
 * Who's signed in, at the end of the app shell's header, and a menu of what they can
 * do about their account: open its settings, choose a colour scheme, and sign out.
 *
 * @param name What to call them, such as their display name.
 * @param withAccountSettings Whether to offer the account's settings, which the user can
 * open only once they've joined.
 */
export function UserMenu({
  name,
  withAccountSettings,
}: {
  name: string
  withAccountSettings: boolean
}) {
  const intl = useIntl()
  const user = useSignedInUser()
  const leavePage = useLeavePage()
  const navigate = useNavigate()
  const [colorScheme, setColorScheme] = useColorScheme()

  return (
    <DropdownMenuTrigger>
      <Button
        variant="ghost"
        className="max-w-60"
        aria-label={intl.formatMessage(
          { id: 'userMenu.label', defaultMessage: 'Account: {name}' },
          { name },
        )}
      >
        <AccountIcon />
        <span className="hidden truncate sm:inline">{name}</span>
      </Button>
      <DropdownMenu placement="bottom end" className="w-64">
        <DropdownMenuGroup
          aria-label={intl.formatMessage({
            id: 'userMenu.signedInAs',
            defaultMessage: 'Signed in as',
          })}
        >
          <DropdownMenuLabel className="flex flex-col gap-0.5 text-sm">
            <span className="truncate font-medium text-popover-foreground">
              {name}
            </span>
            <span className="truncate font-normal">{user.email}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {withAccountSettings ? (
          <>
            <DropdownMenuItem
              onAction={() => {
                void navigate({ to: '/account' })
              }}
            >
              <AccountSettingsIcon />
              {intl.formatMessage({
                id: 'account.heading',
                defaultMessage: 'Account settings',
              })}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuGroup
          aria-label={colorSchemeLabel(intl)}
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[colorScheme]}
          onSelectionChange={(keys) => {
            if (keys !== 'all') {
              const [scheme] = keys
              if (isColorScheme(scheme)) {
                setColorScheme(scheme)
              }
            }
          }}
        >
          <DropdownMenuLabel>{colorSchemeLabel(intl)}</DropdownMenuLabel>
          {COLOR_SCHEMES.map((scheme) => (
            <DropdownMenuItem key={scheme} id={scheme}>
              {colorSchemeName(intl, scheme)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onAction={() => {
            leavePage(user.signOutUrl)
          }}
        >
          <SignOutIcon />
          {intl.formatMessage({
            id: 'userMenu.signOut',
            defaultMessage: 'Sign out',
          })}
        </DropdownMenuItem>
      </DropdownMenu>
    </DropdownMenuTrigger>
  )
}

function colorSchemeLabel(intl: IntlShape): string {
  return intl.formatMessage({
    id: 'userMenu.colorScheme',
    defaultMessage: 'Theme',
  })
}

function colorSchemeName(intl: IntlShape, scheme: ColorScheme): string {
  switch (scheme) {
    case 'system':
      return intl.formatMessage({
        id: 'userMenu.colorScheme.system',
        defaultMessage: 'System',
      })
    case 'light':
      return intl.formatMessage({
        id: 'userMenu.colorScheme.light',
        defaultMessage: 'Light',
      })
    case 'dark':
      return intl.formatMessage({
        id: 'userMenu.colorScheme.dark',
        defaultMessage: 'Dark',
      })
  }
}

function isColorScheme(key: unknown): key is ColorScheme {
  return COLOR_SCHEMES.some((scheme) => scheme === key)
}
