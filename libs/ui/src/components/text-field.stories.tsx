import type { Meta, StoryObj } from '@storybook/react-vite'
import { Form } from 'react-aria-components'
import { expect, userEvent, within } from 'storybook/test'
import { Button } from './button.tsx'
import { TextField } from './text-field.tsx'

const meta = {
  component: TextField,
  args: { label: 'Email', name: 'email', type: 'email' },
} satisfies Meta<typeof TextField>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const WithDescription: Story = {
  args: { description: 'We’ll email you a link and a code.' },
}

export const WithPlaceholder: Story = {
  args: { placeholder: 'you@example.com' },
}

export const Invalid: Story = {
  args: {
    defaultValue: 'not an email',
    isInvalid: true,
    errorMessage: 'Enter an email address.',
  },
}

export const Disabled: Story = { args: { isDisabled: true } }

export const Multiline: Story = {
  args: {
    label: 'Notes',
    name: 'notes',
    type: 'text',
    multiline: true,
  },
  play: async ({ canvasElement }) => {
    const field = within(canvasElement).getByRole('textbox', { name: 'Notes' })

    await expect(field.tagName).toBe('TEXTAREA')
    await userEvent.type(field, 'One line.{Enter}Another.')

    await expect(field).toHaveValue('One line.\nAnother.')
  },
}

// Each state again, so that the accessibility checks cover the dark tokens too.
export const DarkTokens: Story = {
  args: { description: 'We’ll email you a link and a code.' },
  decorators: [
    (Story) => (
      <div className="dark flex flex-col gap-4 bg-background p-4 text-foreground">
        <Story />
        <TextField
          label="Code"
          defaultValue="12345"
          isInvalid
          errorMessage="Enter the 6-digit code."
        />
      </div>
    ),
  ],
}

export const TypedWithTheKeyboard: Story = {
  play: async ({ canvasElement }) => {
    const field = within(canvasElement).getByRole('textbox', { name: 'Email' })

    await userEvent.tab()
    await expect(field).toHaveFocus()
    await userEvent.keyboard('you@example.com')

    await expect(field).toHaveValue('you@example.com')
  },
}

// As a server's problem `errors` reach a field, by its `name`, through the form.
export const WithTheFormsValidationErrors: Story = {
  render: (args) => (
    <Form
      className="flex flex-col items-start gap-4"
      validationErrors={{ email: 'This address can’t receive email.' }}
    >
      <TextField {...args} defaultValue="you@example.com" />
      <Button type="submit">Continue</Button>
    </Form>
  ),
  play: async ({ canvasElement }) => {
    const field = within(canvasElement).getByRole('textbox', { name: 'Email' })

    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await expect(field).toHaveAccessibleDescription(
      'This address can’t receive email.',
    )
  },
}
