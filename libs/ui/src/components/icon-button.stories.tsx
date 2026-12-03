import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, within } from 'storybook/test'
import { IconButton } from './icon-button.tsx'
import { NavigationIcon } from './icons.tsx'

const meta = {
  component: IconButton,
  args: { 'aria-label': 'Show navigation', children: <NavigationIcon /> },
} satisfies Meta<typeof IconButton>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Outline: Story = { args: { variant: 'outline' } }

// Named by its label alone, since its icon is hidden from assistive technology.
export const NamedByItsLabel: Story = {
  args: { onPress: fn() },
  play: async ({ args, canvasElement }) => {
    const button = within(canvasElement).getByRole('button', {
      name: 'Show navigation',
    })

    await expect(button.querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    )
    await userEvent.click(button)
    await expect(args.onPress).toHaveBeenCalledOnce()
  },
}
