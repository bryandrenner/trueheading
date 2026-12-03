import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { IconButton } from './icon-button.tsx'
import { HomeIcon } from './icons.tsx'
import { Tooltip, TooltipTrigger } from './tooltip.tsx'

// As the app shell's collapsed navigation uses it: naming a control that shows only its
// icon, beside it.
function NamedIcon() {
  return (
    <TooltipTrigger>
      <IconButton aria-label="Home">
        <HomeIcon />
      </IconButton>
      <Tooltip placement="end">Home</Tooltip>
    </TooltipTrigger>
  )
}

const meta = {
  component: NamedIcon,
} satisfies Meta<typeof NamedIcon>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

// Left shown, so that the accessibility checks cover the tooltip itself, in each colour
// scheme.
export const ShownOnHover: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    const button = page.getByRole('button', { name: 'Home' })

    // A mouse moves before it reaches the button, and React Aria shows a tooltip on
    // hover only once the pointer has moved, so that a hover that a keyboard causes,
    // such as by scrolling, shows none.
    await userEvent.hover(canvasElement)
    await userEvent.hover(button)

    const tooltip = await page.findByRole('tooltip', { name: 'Home' })
    await expect(tooltip).toBeVisible()
    await expect(button).toHaveAttribute('aria-describedby', tooltip.id)
  },
}

export const ShownOnKeyboardFocus: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.tab()
    await expect(page.getByRole('button', { name: 'Home' })).toHaveFocus()
    await expect(
      await page.findByRole('tooltip', { name: 'Home' }),
    ).toBeVisible()
    await userEvent.keyboard('{Escape}')

    await waitFor(() =>
      expect(page.queryByRole('tooltip')).not.toBeInTheDocument(),
    )
  },
}
