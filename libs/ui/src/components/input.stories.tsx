import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, within } from 'storybook/test'
import { Input } from './input.tsx'

// The field alone, named by `aria-label`. A form uses `TextField`, which gives it a
// label, a description, and an error.
const meta = {
  component: Input,
  args: { 'aria-label': 'Email', name: 'email', type: 'email' },
} satisfies Meta<typeof Input>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const WithPlaceholder: Story = {
  args: { placeholder: 'you@example.com' },
}

export const Invalid: Story = {
  args: { 'aria-invalid': true, defaultValue: 'not an email' },
}

export const Disabled: Story = { args: { disabled: true } }

export const TypedWithTheKeyboard: Story = {
  play: async ({ canvasElement }) => {
    const field = within(canvasElement).getByRole('textbox', { name: 'Email' })

    await userEvent.tab()
    await expect(field).toHaveFocus()
    await userEvent.keyboard('you@example.com')

    await expect(field).toHaveValue('you@example.com')
  },
}
