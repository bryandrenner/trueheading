import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { AppNav, AppNavLink, AppShell, BrandLink } from './app-shell.tsx'
import { Button } from './button.tsx'
import { BusinessItemsIcon, HomeIcon } from './icons.tsx'
import { Link } from './link.tsx'

const LABELS = {
  skipToContent: 'Skip to content',
  navigation: 'Main',
  showNavigation: 'Show navigation',
  collapseNavigation: 'Collapse navigation',
  expandNavigation: 'Expand navigation',
  closeNavigation: 'Close navigation',
}

// As a GUI uses it, though with plain links, where a GUI's come from its router, which
// marks the current page.
const meta = {
  component: AppShell,
  // Edge to edge, as a GUI shows it, so that the footer meets the window's bottom.
  parameters: { layout: 'fullscreen' },
  args: {
    labels: LABELS,
    brand: <BrandLink href="#home">B2C Starter</BrandLink>,
    nav: (
      <AppNav>
        <AppNavLink
          href="#home"
          aria-current="page"
          icon={<HomeIcon />}
          label="Home"
        />
        <AppNavLink
          href="#items"
          icon={<BusinessItemsIcon />}
          label="Business items"
        />
      </AppNav>
    ),
    userMenu: <Button variant="ghost">Ada</Button>,
    footer: (
      <>
        <p>© 2026 B2C Starter</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-2">
          <li>
            <Link href="#terms">Terms</Link>
          </li>
          <li>
            <Link href="#privacy">Privacy</Link>
          </li>
        </ul>
      </>
    ),
    children: (
      <main className="flex flex-col gap-4 p-6">
        <h1 className="text-2xl font-medium">B2C Starter</h1>
        <p>Good morning, Ada</p>
      </main>
    ),
  },
  // The navigation's choices last beyond the page, so each story starts afresh.
  beforeEach: () => {
    window.localStorage.removeItem('appShell.navigationCollapsed')
  },
} satisfies Meta<typeof AppShell>

export default meta

type Story = StoryObj<typeof meta>

// The story tests' viewport is wide, as `vitest.config.ts` sets it, so the navigation
// is a sidebar. Storybook's viewport toolbar shows it narrow, as a sheet.
export const Default: Story = {}

export const CollapsingTheNavigation: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement)
    const toggle = page.getByRole('button', { name: 'Collapse navigation' })
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')

    await userEvent.click(toggle)

    const nav = page.getByRole('navigation', { name: 'Main' })
    await expect(
      within(nav).getByRole('link', { name: 'Home' }),
    ).toHaveAttribute('aria-current', 'page')
    await expect(
      within(nav).getByRole('link', { name: 'Business items' }),
    ).toBeInTheDocument()
    await expect(within(nav).getByText('Home')).toHaveClass('sr-only')
    const expand = page.getByRole('button', { name: 'Expand navigation' })
    await expect(expand).toHaveAttribute('aria-expanded', 'false')

    await userEvent.click(expand)

    await expect(within(nav).getByText('Home')).not.toHaveClass('sr-only')
  },
}

// Each of the rail's links is named in a tooltip, on keyboard focus and on hover, which
// stays shown, so that the accessibility checks cover it.
export const NamingTheRailsLinks: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(
      page.getByRole('button', { name: 'Collapse navigation' }),
    )

    // From the toggle, past the product's name and the user's menu.
    await userEvent.tab()
    await userEvent.tab()
    await userEvent.tab()
    await expect(page.getByRole('link', { name: 'Home' })).toHaveFocus()
    await expect(
      await body.findByRole('tooltip', { name: 'Home' }),
    ).toBeVisible()

    // As a mouse moves, before it reaches the link, as the tooltip's story says.
    await userEvent.hover(page.getByRole('main'))
    await userEvent.hover(page.getByRole('link', { name: 'Business items' }))

    await expect(
      await body.findByRole('tooltip', { name: 'Business items' }),
    ).toBeVisible()
  },
}

// The expanded sidebar's links show their labels, so they need no tooltip.
export const ExpandedWithoutTooltips: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement)

    await userEvent.hover(page.getByRole('main'))
    await userEvent.hover(page.getByRole('link', { name: 'Business items' }))

    await expect(
      within(canvasElement.ownerDocument.body).queryByRole('tooltip'),
    ).not.toBeInTheDocument()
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

// A short page's footer sits at the bottom of the window, not below the page's content.
export const FooterAtTheBottom: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement)
    const footer = page.getByRole('contentinfo')

    await expect(
      within(footer).getByRole('link', { name: 'Terms' }),
    ).toBeVisible()
    await expect(Math.round(footer.getBoundingClientRect().bottom)).toBe(
      canvasElement.ownerDocument.documentElement.clientHeight,
    )
  },
}
