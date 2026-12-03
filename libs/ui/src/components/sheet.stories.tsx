import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { Button } from './button.tsx'
import {
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from './sheet.tsx'

function Navigation() {
  return (
    <SheetTrigger>
      <Button variant="outline">Show navigation</Button>
      <SheetContent side="left" closeLabel="Close">
        <SheetHeader>
          <SheetTitle>Navigation</SheetTitle>
        </SheetHeader>
        <ul className="flex flex-col gap-2 px-4">
          <li>
            <a className="underline" href="#home">
              Home
            </a>
          </li>
          <li>
            <a className="underline" href="#items">
              Business items
            </a>
          </li>
        </ul>
      </SheetContent>
    </SheetTrigger>
  )
}

const meta = {
  component: Navigation,
} satisfies Meta<typeof Navigation>

export default meta

type Story = StoryObj<typeof meta>

export const Closed: Story = {}

// Left open, so that the accessibility checks cover the sheet itself, in each colour
// scheme.
export const Open: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(page.getByRole('button', { name: 'Show navigation' }))

    const sheet = await page.findByRole('dialog', { name: 'Navigation' })
    // Once it has faded in.
    await waitFor(() => expect(sheet).toBeVisible())
  },
}

export const ClosedByItsButton: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(page.getByRole('button', { name: 'Show navigation' }))
    await userEvent.click(await page.findByRole('button', { name: 'Close' }))

    // Once it has faded out.
    await waitFor(() =>
      expect(page.queryByRole('dialog')).not.toBeInTheDocument(),
    )
  },
}

export const ClosedByEscape: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(page.getByRole('button', { name: 'Show navigation' }))
    await page.findByRole('dialog')
    await userEvent.keyboard('{Escape}')

    await expect(page.queryByRole('dialog')).not.toBeInTheDocument()
    // Once it has faded out, and React Aria has moved the focus back.
    await waitFor(() =>
      expect(
        page.getByRole('button', { name: 'Show navigation' }),
      ).toHaveFocus(),
    )
  },
}
