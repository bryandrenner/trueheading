import type { Meta, StoryObj } from '@storybook/react-vite'
import { Form } from 'react-aria-components'
import { expect, userEvent, within } from 'storybook/test'
import { Button } from './button.tsx'
import { Select } from './select.tsx'

const meta = {
  component: Select,
  args: {
    label: 'Month',
    name: 'month',
    placeholder: 'Choose a month',
    options: [
      { value: '1', label: 'January' },
      { value: '2', label: 'February' },
      { value: '3', label: 'March' },
    ],
  },
} satisfies Meta<typeof Select>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Chosen: Story = { args: { defaultValue: '2' } }

export const WithDescription: Story = {
  args: { description: 'The month it’s for.' },
}

export const Invalid: Story = {
  args: { isInvalid: true, errorMessage: 'Choose a month.' },
}

export const Disabled: Story = { args: { isDisabled: true } }

// A red asterisk ends its label, which only sighted users need, so its name is unchanged.
export const Required: Story = {
  args: { isRequired: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const button = canvas.getByRole('button', { name: /Month/ })

    await expect(canvas.getByText('*')).toBeVisible()
    await expect(button).not.toHaveAccessibleName(/\*/)
  },
}

// Its list opens from the keyboard, and an option is chosen with it.
export const ChosenWithTheKeyboard: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const button = canvas.getByRole('button', { name: /Month/ })

    await userEvent.tab()
    await expect(button).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}')
    // The list opens in a popover, outside the story's own element.
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByRole('listbox')).toBeVisible()
    await userEvent.keyboard('{ArrowDown}{Enter}')

    await expect(button).toHaveTextContent('February')
  },
}

// As a server's problem `errors` reach a field, by its `name`, through the form.
export const WithTheFormsValidationErrors: Story = {
  render: (args) => (
    <Form
      className="flex flex-col items-start gap-4"
      validationErrors={{
        month: 'Another subitem of this business item has this month.',
      }}
    >
      <Select {...args} />
      <Button type="submit">Save</Button>
    </Form>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await expect(
      canvas.getByText('Another subitem of this business item has this month.'),
    ).toBeVisible()
    await expect(canvas.getByRole('button', { name: /Month/ })).toHaveAttribute(
      'aria-describedby',
    )
  },
}
