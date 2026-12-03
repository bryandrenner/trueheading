import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from './alert-dialog.tsx'
import { Button } from './button.tsx'

function ConfirmLeaving() {
  return (
    <AlertDialogTrigger>
      <Button variant="outline">Leave</Button>
      <AlertDialog>
        <AlertDialogHeader>
          <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
          <AlertDialogDescription>
            You’ll lose the edits you haven’t saved.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep editing</AlertDialogCancel>
          <AlertDialogAction variant="destructive">Leave</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialog>
    </AlertDialogTrigger>
  )
}

const meta = {
  component: ConfirmLeaving,
} satisfies Meta<typeof ConfirmLeaving>

export default meta

type Story = StoryObj<typeof meta>

export const Closed: Story = {}

// Left open, so that the accessibility checks cover the dialog itself, in each colour
// scheme. The safest choice has the focus.
export const Open: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(page.getByRole('button', { name: 'Leave' }))

    const dialog = await page.findByRole('alertdialog', {
      name: 'Leave without saving?',
    })
    // Once it has faded in.
    await waitFor(() => expect(dialog).toBeVisible())
    await expect(
      within(dialog).getByRole('button', { name: 'Keep editing' }),
    ).toHaveFocus()
  },
}

export const ClosedByAction: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(page.getByRole('button', { name: 'Leave' }))
    const dialog = await page.findByRole('alertdialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Leave' }))

    // Once it has faded out.
    await waitFor(() =>
      expect(page.queryByRole('alertdialog')).not.toBeInTheDocument(),
    )
  },
}

export const ClosedByEscape: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(page.getByRole('button', { name: 'Leave' }))
    await page.findByRole('alertdialog')
    await userEvent.keyboard('{Escape}')

    // Once it has faded out.
    await waitFor(() =>
      expect(page.queryByRole('alertdialog')).not.toBeInTheDocument(),
    )
    // And React Aria has moved the focus back.
    await waitFor(() =>
      expect(page.getByRole('button', { name: 'Leave' })).toHaveFocus(),
    )
  },
}
