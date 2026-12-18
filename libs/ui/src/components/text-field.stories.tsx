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

// A red asterisk ends its label, which only sighted users need, so its name is unchanged.
export const Required: Story = {
  args: { isRequired: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const field = canvas.getByRole('textbox', { name: 'Email' })

    await expect(canvas.getByText('*')).toBeVisible()
    await expect(field).toHaveAccessibleName('Email')
    await expect(field).toBeRequired()
  },
}

export const NotRequired: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('*')).not.toBeVisible()
  },
}

// Named for assistive technology alone, where something beside it shows what it's for.
export const WithItsLabelHidden: Story = {
  args: { isLabelHidden: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await expect(canvas.getByRole('textbox', { name: 'Email' })).toBeVisible()
    await expect(canvas.getByText('Email')).toHaveClass('sr-only')
  },
}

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
