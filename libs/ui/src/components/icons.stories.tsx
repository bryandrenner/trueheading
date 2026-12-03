import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { Button } from './button.tsx'
import {
  AddIcon,
  ClearIcon,
  DeleteIcon,
  EditIcon,
  RestoreIcon,
  SignOutIcon,
  TrashIcon,
} from './icons.tsx'

// Each icon as it's used: at the start of a button, beside the text that names it.
const meta = {
  component: Button,
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Button>
        <AddIcon />
        Add an item
      </Button>
      <Button>
        <EditIcon />
        Edit
      </Button>
      <Button variant="destructive">
        <DeleteIcon />
        Delete
      </Button>
      <Button variant="outline">
        <TrashIcon />
        Trash
      </Button>
      <Button>
        <RestoreIcon />
        Restore
      </Button>
      <Button variant="ghost">
        <ClearIcon />
        Clear filters
      </Button>
      <Button variant="outline">
        <SignOutIcon />
        Sign out
      </Button>
    </div>
  ),
} satisfies Meta<typeof Button>

export default meta

type Story = StoryObj<typeof meta>

export const InButtons: Story = {
  // Hidden from assistive technology, so that a screen reader reads only the text.
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Delete' })

    await expect(button.querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    )
  },
}
