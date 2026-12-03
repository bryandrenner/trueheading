import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import { Button } from './button.tsx'
import { createToastQueue, Toaster } from './toast.tsx'

function Toasts({ onUndo }: { onUndo?: () => void }) {
  // One queue for each story, as a GUI has one for itself.
  const [queue] = useState(createToastQueue)
  return (
    <>
      <div className="flex gap-3">
        <Button
          onPress={() => {
            queue.add({
              title: 'Moved elm-planter to the trash.',
              action: { label: 'Undo', onAction: () => onUndo?.() },
            })
          }}
        >
          Delete
        </Button>
        <Button
          variant="outline"
          onPress={() => {
            queue.add({ title: 'Restored elm-planter.' }, { timeout: 5000 })
          }}
        >
          Restore
        </Button>
      </div>
      <Toaster queue={queue} />
    </>
  )
}

const meta = {
  component: Toasts,
} satisfies Meta<typeof Toasts>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const WithAnAction: Story = {
  args: { onUndo: fn() },
  play: async ({ args, canvasElement }) => {
    // The region is outside the story's own element, on the page.
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(page.getByRole('button', { name: 'Delete' }))

    const toast = await page.findByRole('alertdialog')
    await expect(toast).toHaveTextContent('Moved elm-planter to the trash.')
    await userEvent.click(within(toast).getByRole('button', { name: 'Undo' }))

    await expect(args.onUndo).toHaveBeenCalledOnce()
    await waitFor(() => expect(page.queryByRole('alertdialog')).toBeNull())
  },
}

export const ClosedByItsButton: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(page.getByRole('button', { name: 'Restore' }))
    const toast = await page.findByRole('alertdialog')
    await userEvent.click(within(toast).getByRole('button', { name: 'Close' }))

    await waitFor(() => expect(page.queryByRole('alertdialog')).toBeNull())
  },
}

// So that the accessibility checks cover a toast in the dark tokens too.
export const DarkTokens: Story = {
  decorators: [
    (Story) => (
      <div className="dark bg-background p-4 text-foreground">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(page.getByRole('button', { name: 'Delete' }))

    await expect(await page.findByRole('alertdialog')).toBeVisible()
  },
}
