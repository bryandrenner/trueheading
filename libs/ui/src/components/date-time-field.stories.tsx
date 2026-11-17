import { parseZonedDateTime } from '@internationalized/date'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Form } from 'react-aria-components'
import { expect, userEvent, within } from 'storybook/test'
import { Button } from './button.tsx'
import { DateTimeField } from './date-time-field.tsx'

const meta = {
  component: DateTimeField,
  args: { label: 'Start', name: 'start', granularity: 'minute' },
} satisfies Meta<typeof DateTimeField>

export default meta

type Story = StoryObj<typeof meta>

const NOVEMBER_17 = parseZonedDateTime('2026-11-17T09:30[America/Chicago]')

export const Default: Story = {}

export const WithAValue: Story = { args: { defaultValue: NOVEMBER_17 } }

export const WithDescription: Story = {
  args: { description: 'In your time zone.' },
}

export const Invalid: Story = {
  args: {
    defaultValue: NOVEMBER_17,
    isInvalid: true,
    errorMessage: 'Enter an end that isn’t before the start.',
  },
}

export const Disabled: Story = { args: { isDisabled: true } }

// Each state again, so that the accessibility checks cover the dark tokens too.
export const DarkTokens: Story = {
  args: { description: 'In your time zone.', defaultValue: NOVEMBER_17 },
  decorators: [
    (Story) => (
      <div className="dark flex flex-col gap-4 bg-background p-4 text-foreground">
        <Story />
        <DateTimeField
          label="End"
          granularity="minute"
          isInvalid
          errorMessage="Enter when it ends."
        />
      </div>
    ),
  ],
}

// Each segment takes typing, and moves on to the next once it's full.
export const TypedWithTheKeyboard: Story = {
  args: { defaultValue: NOVEMBER_17 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.tab()
    await expect(
      canvas.getByRole('spinbutton', { name: /^month, Start/ }),
    ).toHaveFocus()
    await userEvent.keyboard('12')

    await expect(
      canvas.getByRole('spinbutton', { name: /^month, Start/ }),
    ).toHaveAttribute('aria-valuenow', '12')
    await expect(
      canvas.getByRole('spinbutton', { name: /^day, Start/ }),
    ).toHaveFocus()
  },
}

// As a server's problem `errors` reach a field, by its `name`, through the form.
export const WithTheFormsValidationErrors: Story = {
  render: (args) => (
    <Form
      className="flex flex-col items-start gap-4"
      validationErrors={{ start: 'Enter when it starts.' }}
    >
      <DateTimeField {...args} />
      <Button type="submit">Save</Button>
    </Form>
  ),
  play: async ({ canvasElement }) => {
    const month = within(canvasElement).getByRole('spinbutton', {
      name: /^month, Start/,
    })

    await expect(month).toHaveAttribute('aria-invalid', 'true')
    await expect(month).toHaveAccessibleDescription(/Enter when it starts\./)
  },
}
