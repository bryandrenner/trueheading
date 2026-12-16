import { parseZonedDateTime } from '@internationalized/date'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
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

// A red asterisk ends its label, which only sighted users need, so its name is unchanged.
export const Required: Story = {
  args: { isRequired: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await expect(canvas.getByText('*')).toBeVisible()
    await expect(canvas.getByRole('group', { name: 'Start' })).toBeVisible()
  },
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

// Says which button submitted its form, as the form's `onSubmit` sees it.
function FormWithTwoButtons(args: React.ComponentProps<typeof DateTimeField>) {
  const [submitter, setSubmitter] = useState<string>()
  return (
    <Form
      className="flex flex-col items-start gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        const { nativeEvent } = event
        setSubmitter(
          nativeEvent instanceof SubmitEvent
            ? (nativeEvent.submitter?.textContent ?? undefined)
            : undefined,
        )
      }}
    >
      <DateTimeField {...args} />
      <Button type="submit" variant="outline">
        Apply
      </Button>
      <Button type="submit">Apply and close</Button>
      <output>
        {submitter === undefined ? null : `Submitted by ${submitter}`}
      </output>
    </Form>
  )
}

// As Enter in a text field does, through the form's first submit button, though React
// Aria's segments aren't inputs, which the browser would submit on its own.
export const SubmitsItsFormOnEnter: Story = {
  args: { defaultValue: NOVEMBER_17 },
  render: (args) => <FormWithTwoButtons {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.click(
      canvas.getByRole('spinbutton', { name: /^day, Start/ }),
    )
    await userEvent.keyboard('{Enter}')

    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Submitted by Apply',
    )
  },
}
