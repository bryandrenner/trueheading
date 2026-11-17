import type { Meta, StoryObj } from '@storybook/react-vite'
import { Form } from 'react-aria-components'
import { expect, userEvent, within } from 'storybook/test'
import { Button } from './button.tsx'
import { Checkbox } from './checkbox.tsx'

const meta = {
  component: Checkbox,
  args: { label: 'I accept the terms', name: 'acceptsTerms' },
} satisfies Meta<typeof Checkbox>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Checked: Story = { args: { defaultSelected: true } }

export const WithDescription: Story = {
  args: { description: 'You can read them before you accept.' },
}

export const Invalid: Story = {
  args: { isInvalid: true, errorMessage: 'Accept the terms to continue.' },
}

export const Disabled: Story = { args: { isDisabled: true } }

// Each state again, so that the accessibility checks cover the dark tokens too.
export const DarkTokens: Story = {
  args: { description: 'You can read them before you accept.' },
  decorators: [
    (Story) => (
      <div className="dark flex flex-col gap-4 bg-background p-4 text-foreground">
        <Story />
        <Checkbox label="Checked" defaultSelected />
        <Checkbox
          label="Invalid"
          isInvalid
          errorMessage="Accept the terms to continue."
        />
      </div>
    ),
  ],
}

export const CheckedWithTheKeyboard: Story = {
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByRole('checkbox', {
      name: 'I accept the terms',
    })

    await userEvent.tab()
    await expect(box).toHaveFocus()
    await userEvent.keyboard(' ')

    await expect(box).toBeChecked()
  },
}

export const CheckedByItsLabel: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.click(canvas.getByText('I accept the terms'))

    await expect(
      canvas.getByRole('checkbox', { name: 'I accept the terms' }),
    ).toBeChecked()
  },
}

// A required box that's left unchecked stops the form, and says why.
export const RequiredInAForm: Story = {
  args: { isRequired: true, errorMessage: 'Accept the terms to continue.' },
  render: (args) => (
    <Form className="flex flex-col items-start gap-4">
      <Checkbox {...args} />
      <Button type="submit">Continue</Button>
    </Form>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.click(canvas.getByRole('button', { name: 'Continue' }))

    const box = canvas.getByRole('checkbox', { name: 'I accept the terms' })
    await expect(box).toHaveAttribute('aria-invalid', 'true')
    await expect(box).toHaveAccessibleDescription(
      'Accept the terms to continue.',
    )
  },
}
