import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, within } from 'storybook/test'
import { Textarea } from './textarea.tsx'

// The field alone, named by `aria-label`. A form uses a `multiline` `TextField`, which
// gives it a label, a description, and an error.
const meta = {
  component: Textarea,
  args: { 'aria-label': 'Notes', name: 'notes' },
} satisfies Meta<typeof Textarea>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const WithPlaceholder: Story = {
  args: { placeholder: 'What should your team know?' },
}

export const Invalid: Story = {
  args: { 'aria-invalid': true, defaultValue: 'Too long.' },
}

export const Disabled: Story = { args: { disabled: true } }

export const TypedOnSeveralLines: Story = {
  play: async ({ canvasElement }) => {
    const field = within(canvasElement).getByRole('textbox', { name: 'Notes' })

    await userEvent.type(field, 'One line.{Enter}Another.')

    await expect(field).toHaveValue('One line.\nAnother.')
  },
}
