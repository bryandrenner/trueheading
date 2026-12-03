import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { AppNav, AppNavLink, AppShell, BrandLink } from './app-shell.tsx'
import { Button } from './button.tsx'
import { BusinessItemsIcon, HomeIcon } from './icons.tsx'

const LABELS = {
  skipToContent: 'Skip to content',
  navigation: 'Main',
  showNavigation: 'Show navigation',
  hideNavigation: 'Hide navigation',
  closeNavigation: 'Close navigation',
}

// As a GUI uses it, though with plain links, where a GUI's come from its router, which
// marks the current page.
const meta = {
  component: AppShell,
  args: {
    labels: LABELS,
    brand: <BrandLink href="#home">B2C Starter</BrandLink>,
    nav: (
      <AppNav>
        <AppNavLink href="#home" aria-current="page">
          <HomeIcon />
          Home
        </AppNavLink>
        <AppNavLink href="#items">
          <BusinessItemsIcon />
          Business items
        </AppNavLink>
      </AppNav>
    ),
    userMenu: <Button variant="ghost">Ada</Button>,
    children: (
      <main className="flex flex-col gap-4 p-6">
        <h1 className="text-2xl font-medium">B2C Starter</h1>
        <p>Good morning, Ada</p>
      </main>
    ),
  },
  // The navigation's choices last beyond the page, so each story starts afresh.
  beforeEach: () => {
    window.localStorage.removeItem('appShell.sidebarHidden')
  },
} satisfies Meta<typeof AppShell>

export default meta

type Story = StoryObj<typeof meta>

// The story tests' viewport is wide, as `vitest.config.ts` sets it, so the navigation
// is a sidebar. Storybook's viewport toolbar shows it narrow, as a sheet.
export const Default: Story = {}

export const HidingTheSidebar: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement)
    const toggle = page.getByRole('button', { name: 'Hide navigation' })
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(
      page.getByRole('navigation', { name: 'Main' }),
    ).toBeInTheDocument()

    await userEvent.click(toggle)

    await expect(
      page.queryByRole('navigation', { name: 'Main' }),
    ).not.toBeInTheDocument()
    await expect(
      page.getByRole('button', { name: 'Show navigation' }),
    ).toHaveAttribute('aria-expanded', 'false')
  },
}

export const MarkingTheCurrentPage: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement)

    await expect(page.getByRole('link', { name: 'Home' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  },
}

export const SkippingToTheContent: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement)

    await userEvent.tab()
    const skipLink = page.getByRole('link', { name: 'Skip to content' })
    await expect(skipLink).toHaveFocus()
    await userEvent.keyboard('{Enter}')

    await waitFor(() =>
      expect(
        canvasElement.ownerDocument.getElementById('app-shell-content'),
      ).toHaveFocus(),
    )
  },
}

// Before the user may use the product, such as while they join, there's nothing to
// navigate to.
export const WithoutNavigation: Story = {
  args: { nav: undefined },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement)

    await expect(
      page.queryByRole('button', { name: /navigation/ }),
    ).not.toBeInTheDocument()
    await expect(page.queryByRole('navigation')).not.toBeInTheDocument()
  },
}
