import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import { Button } from './button.tsx'
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './dropdown-menu.tsx'
import { AccountSettingsIcon, SignOutIcon } from './icons.tsx'

// A menu as the app shell's user menu uses it: a heading, a link, a single-choice
// section, and an action.
function UserMenu({
  onSignOut,
  onColorScheme,
}: {
  onSignOut?: () => void
  onColorScheme?: (scheme: string) => void
}) {
  return (
    <DropdownMenuTrigger>
      <Button variant="ghost">Ada</Button>
      <DropdownMenu placement="bottom end" className="w-56">
        <DropdownMenuGroup aria-label="Signed in as">
          <DropdownMenuLabel>ada@example.test</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem href="#account">
          <AccountSettingsIcon />
          Account settings
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuGroup
          aria-label="Theme"
          selectionMode="single"
          defaultSelectedKeys={['system']}
          onSelectionChange={(keys) => {
            if (keys !== 'all') {
              onColorScheme?.(String([...keys][0]))
            }
          }}
        >
          <DropdownMenuLabel>Theme</DropdownMenuLabel>
          <DropdownMenuItem id="system">System</DropdownMenuItem>
          <DropdownMenuItem id="light">Light</DropdownMenuItem>
          <DropdownMenuItem id="dark">Dark</DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onAction={() => onSignOut?.()}>
          <SignOutIcon />
          Sign out
        </DropdownMenuItem>
      </DropdownMenu>
    </DropdownMenuTrigger>
  )
}

const meta = {
  component: UserMenu,
} satisfies Meta<typeof UserMenu>

export default meta

type Story = StoryObj<typeof meta>

export const Closed: Story = {}

// Left open, so that the accessibility checks cover the menu itself, in each colour
// scheme.
export const Open: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(page.getByRole('button', { name: 'Ada' }))

    await expect(await page.findByRole('menu')).toBeVisible()
    await expect(
      page.getByRole('menuitemradio', { name: 'System' }),
    ).toBeChecked()
  },
}

export const ChoosingAnItem: Story = {
  args: { onSignOut: fn() },
  play: async ({ args, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(page.getByRole('button', { name: 'Ada' }))
    await userEvent.click(
      await page.findByRole('menuitem', { name: 'Sign out' }),
    )

    await expect(args.onSignOut).toHaveBeenCalledOnce()
    await expect(page.queryByRole('menu')).not.toBeInTheDocument()
  },
}

export const ChoosingOneOfASection: Story = {
  args: { onColorScheme: fn() },
  play: async ({ args, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(page.getByRole('button', { name: 'Ada' }))
    await userEvent.click(
      await page.findByRole('menuitemradio', { name: 'Dark' }),
    )

    await expect(args.onColorScheme).toHaveBeenCalledWith('dark')
  },
}

export const ByKeyboard: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.tab()
    await userEvent.keyboard('{Enter}')
    await expect(await page.findByRole('menu')).toBeVisible()
    await userEvent.keyboard('{Escape}')

    await expect(page.queryByRole('menu')).not.toBeInTheDocument()
    // Once React Aria has moved the focus back, after the menu closes.
    await waitFor(() =>
      expect(page.getByRole('button', { name: 'Ada' })).toHaveFocus(),
    )
  },
}
