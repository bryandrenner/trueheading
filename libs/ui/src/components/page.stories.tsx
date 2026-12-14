import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { Page, PageHeading } from './page.tsx'

const meta = {
  component: Page,
  // Edge to edge, as a GUI shows it, so that the page's own padding is all there is.
  parameters: { layout: 'fullscreen' },
  args: {
    children: (
      <>
        <PageHeading>Account settings</PageHeading>
        <p>Change how the rest of your team sees you, and how you sign in.</p>
      </>
    ),
  },
} satisfies Meta<typeof Page>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const main = within(canvasElement).getByRole('main')

    await expect(
      within(main).getByRole('heading', { level: 1, name: 'Account settings' }),
    ).toBeVisible()
  },
}

// For a table, which needs more room than text does.
export const Wide: Story = {
  args: {
    width: 'wide',
    children: (
      <>
        <PageHeading>Business items</PageHeading>
        {/* As wide as the page lets it be, as a table is. */}
        <div className="w-full border-y border-border py-2">Widget</div>
      </>
    ),
  },
  play: async ({ canvasElement }) => {
    const main = within(canvasElement).getByRole('main')

    // Tailwind's `max-w-5xl`, at the browser's default font size.
    await expect(main.getBoundingClientRect().width).toBe(1024)
  },
}

// As it replaces a form that was submitted, so that assistive technology reads on from
// it, rather than from the page's start.
export const FocusingTheHeading: Story = {
  args: {
    children: (
      <PageHeading tabIndex={-1} className="outline-none">
        Check your email
      </PageHeading>
    ),
  },
  play: async ({ canvasElement }) => {
    const heading = within(canvasElement).getByRole('heading', { level: 1 })

    heading.focus()

    await expect(heading).toHaveFocus()
  },
}
