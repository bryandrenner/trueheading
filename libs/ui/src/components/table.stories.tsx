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
  onOpen,
}: {
  onSortChange?: (sort: SortDescriptor) => void
  /** Makes each row open its item, which it's given the ID of. */
  onOpen?: (id: string) => void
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
          <TableRow
            {...(onOpen === undefined
              ? {}
              : {
                  onAction: () => {
                    onOpen(item.id)
                  },
                })}
          >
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

export const RowsThatOpenTheirItem: Story = {
  args: { onOpen: fn() },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    const row = canvas.getByRole('row', { name: /Basil grow kit/ })
    await expect(getComputedStyle(row).cursor).toBe('pointer')

    await userEvent.click(within(row).getByText('Fragile.'))

    await expect(args.onOpen).toHaveBeenLastCalledWith('basil-kit')
  },
}

export const ARowOpenedWithTheKeyboard: Story = {
  args: { onOpen: fn() },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)

    // Into the first row, whose action makes it a stop of its own, then down a row.
    await userEvent.tab()
    await expect(
      canvas.getByRole('row', { name: /Aurora desk lamp/ }),
    ).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}{Enter}')

    await expect(args.onOpen).toHaveBeenLastCalledWith('basil-kit')
  },
}

export const RowsWithoutAnAction: Story = {
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByRole('row', {
      name: /Basil grow kit/,
    })
    await expect(getComputedStyle(row).cursor).not.toBe('pointer')
  },
}
