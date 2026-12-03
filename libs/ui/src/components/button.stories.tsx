import type { Meta, StoryObj } from '@storybook/react-vite'
import type { CSSProperties } from 'react'
import { expect, fn, userEvent, within } from 'storybook/test'
import { Button, LinkButton } from './button.tsx'

const meta = {
  component: Button,
  args: { children: 'Save' },
} satisfies Meta<typeof Button>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Outline: Story = { args: { variant: 'outline' } }

export const Secondary: Story = { args: { variant: 'secondary' } }

export const Ghost: Story = { args: { variant: 'ghost' } }

export const Destructive: Story = {
  args: { children: 'Delete', variant: 'destructive' },
}

export const Link: Story = { args: { variant: 'link' } }

export const Disabled: Story = { args: { isDisabled: true } }

export const AsLink: Story = {
  render: () => <LinkButton href="#somewhere">Go somewhere</LinkButton>,
}

// Each variant again, so that the accessibility checks cover the dark tokens too.
export const DarkTokens: Story = {
  decorators: [
    (Story) => (
      <div className="dark flex gap-2 bg-background p-4 text-foreground">
        <Story />
        <Button variant="outline">Outline</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="destructive">Delete</Button>
        <Button variant="link">Link</Button>
      </div>
    ),
  ],
}

export const PressedWithTheKeyboard: Story = {
  args: { onPress: fn() },
  play: async ({ args, canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Save' })

    await userEvent.tab()
    await expect(button).toHaveFocus()
    await userEvent.keyboard('{Enter}')

    await expect(args.onPress).toHaveBeenCalledOnce()
  },
}

// Shows that the button's color comes from a design token, through Tailwind, so that
// changing a token restyles what uses it. It sets the text's token too, so that the
// contrast check passes in either colour scheme.
export const StyledByTheTokens: Story = {
  decorators: [
    (Story) => (
      <div
        style={
          {
            '--primary': 'rgb(1 2 3)',
            '--primary-foreground': 'rgb(255 255 255)',
          } as CSSProperties
        }
      >
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Save' })

    await expect(getComputedStyle(button).backgroundColor).toBe('rgb(1, 2, 3)')
  },
}
