import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { RequiredFieldsNote } from './required-fields-note.tsx'
import { TextField } from './text-field.tsx'

const meta = {
  component: RequiredFieldsNote,
  args: { label: 'Required fields' },
} satisfies Meta<typeof RequiredFieldsNote>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

// Above the fields whose asterisk it explains.
export const AboveAForm: Story = {
  render: (args) => (
    <div className="flex max-w-md flex-col gap-6">
      <RequiredFieldsNote {...args} />
      <TextField label="Name" name="name" isRequired />
      <TextField label="Notes (optional)" name="notes" multiline />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const note = within(canvasElement).getByText('Required fields')

    await expect(note).toBeVisible()
    await expect(note).toHaveAttribute('aria-hidden', 'true')
  },
}
