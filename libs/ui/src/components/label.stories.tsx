import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, within } from 'storybook/test'
import { Input } from './input.tsx'
import { Label } from './label.tsx'

// Beside an input that it names by `htmlFor`. A form uses `TextField`, which ties the
// two together itself.
const meta = {
  component: Label,
  args: { children: 'Email', htmlFor: 'email' },
  render: (args) => (
    <div className="flex flex-col gap-3">
      <Label {...args} />
      <Input id="email" type="email" />
    </div>
  ),
} satisfies Meta<typeof Label>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const FocusesItsField: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.click(canvas.getByText('Email'))

    await expect(canvas.getByRole('textbox', { name: 'Email' })).toHaveFocus()
  },
}
