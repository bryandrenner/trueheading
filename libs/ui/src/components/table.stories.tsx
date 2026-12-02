import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import type { SortDescriptor } from 'react-aria-components'
import { expect, fn, userEvent, within } from 'storybook/test'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './table.tsx'

const ITEMS = [
  { id: 'aurora-lamp', name: 'Aurora desk lamp', rank: 1 },
  { id: 'basil-kit', name: 'Basil grow kit', rank: 2 },
]

function Items({
  onSortChange,
}: {
  onSortChange?: (sort: SortDescriptor) => void
}) {
  const [sort, setSort] = useState<SortDescriptor>({
    column: 'name',
    direction: 'ascending',
  })
  return (
    <Table
      aria-label="Items"
      sortDescriptor={sort}
      onSortChange={(next) => {
        setSort(next)
        onSortChange?.(next)
      }}
    >
      <TableHeader>
        <TableHead id="name" isRowHeader allowsSorting>
          Name
        </TableHead>
        <TableHead id="rank" allowsSorting>
          Rank
        </TableHead>
        <TableHead id="notes">Notes</TableHead>
      </TableHeader>
      <TableBody items={ITEMS}>
        {(item) => (
          <TableRow>
            <TableCell>{item.name}</TableCell>
            <TableCell>{item.rank}</TableCell>
            <TableCell>Fragile.</TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  )
}

const meta = {
  component: Items,
} satisfies Meta<typeof Items>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

// Each state again, so that the accessibility checks cover the dark tokens too.
export const DarkTokens: Story = {
  decorators: [
    (Story) => (
      <div className="dark bg-background p-4 text-foreground">
        <Story />
      </div>
    ),
  ],
}

// So that it scrolls on its own, rather than the page.
export const NarrowerThanItsColumns: Story = {
  decorators: [
    (Story) => (
      <div className="w-40">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const table = within(canvasElement).getByRole('grid', { name: 'Items' })

    await expect(table.parentElement?.scrollWidth).toBeGreaterThan(160)
    await expect(table.parentElement?.clientWidth).toBeLessThanOrEqual(160)
  },
}

export const SortedByPressingAColumn: Story = {
  args: { onSortChange: fn() },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    const name = canvas.getByRole('columnheader', { name: 'Name' })
    const rank = canvas.getByRole('columnheader', { name: 'Rank' })
    await expect(name).toHaveAttribute('aria-sort', 'ascending')

    await userEvent.click(rank)

    await expect(rank).toHaveAttribute('aria-sort', 'ascending')
    await expect(name).toHaveAttribute('aria-sort', 'none')

    await userEvent.click(rank)

    await expect(rank).toHaveAttribute('aria-sort', 'descending')
    await expect(args.onSortChange).toHaveBeenLastCalledWith({
      column: 'rank',
      direction: 'descending',
    })
  },
}

export const SortedWithTheKeyboard: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.tab()
    await userEvent.keyboard('{ArrowUp}{Enter}')

    await expect(
      canvas.getByRole('columnheader', { name: 'Name' }),
    ).toHaveAttribute('aria-sort', 'descending')
  },
}

export const AColumnThatCantBeSorted: Story = {
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('columnheader', { name: 'Notes' }),
    ).not.toHaveAttribute('aria-sort')
  },
}
