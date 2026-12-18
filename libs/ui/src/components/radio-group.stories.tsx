import type { Meta, StoryObj } from '@storybook/react-vite'
import { Form } from 'react-aria-components'
import { expect, userEvent, within } from 'storybook/test'
import { Button } from './button.tsx'
import { RadioGroup } from './radio-group.tsx'

const meta = {
  component: RadioGroup,
  args: {
    label: 'Tier',
    name: 'tier',
    orientation: 'horizontal',
    options: [
      { value: 'A', label: 'A' },
      { value: 'B', label: 'B' },
      { value: 'C', label: 'C' },
    ],
  },
} satisfies Meta<typeof RadioGroup>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Chosen: Story = { args: { defaultValue: 'B' } }

export const Vertical: Story = { args: { orientation: 'vertical' } }

export const WithDescription: Story = {
  args: { description: 'A is the highest.' },
}

export const Invalid: Story = {
  args: { isInvalid: true, errorMessage: 'Choose a tier.' },
}

export const Disabled: Story = { args: { isDisabled: true } }

// A red asterisk ends its label, which only sighted users need, so its name is unchanged.
export const Required: Story = {
  args: { isRequired: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const group = canvas.getByRole('radiogroup', { name: 'Tier' })

    await expect(canvas.getByText('*')).toBeVisible()
    await expect(group).toHaveAccessibleName('Tier')
    await expect(group).toHaveAttribute('aria-required', 'true')
  },
}

export const ChosenWithTheKeyboard: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.tab()
    await expect(canvas.getByRole('radio', { name: 'A' })).toHaveFocus()
    await userEvent.keyboard('{ArrowRight}')

    await expect(canvas.getByRole('radio', { name: 'B' })).toBeChecked()
  },
}

export const ChosenByItsLabel: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.click(canvas.getByText('C'))

    await expect(canvas.getByRole('radio', { name: 'C' })).toBeChecked()
    await expect(canvas.getByRole('radiogroup', { name: 'Tier' })).toBeVisible()
  },
}

// As a server's problem `errors` reach a group, by its `name`, through the form.
export const WithTheFormsValidationErrors: Story = {
  render: (args) => (
    <Form
      className="flex flex-col items-start gap-4"
      validationErrors={{ tier: 'Choose tier A, B, or C.' }}
    >
      <RadioGroup {...args} />
      <Button type="submit">Save</Button>
    </Form>
  ),
  play: async ({ canvasElement }) => {
    const group = within(canvasElement).getByRole('radiogroup', {
      name: 'Tier',
    })

    await expect(group).toHaveAttribute('aria-invalid', 'true')
    await expect(group).toHaveAccessibleDescription('Choose tier A, B, or C.')
  },
}
