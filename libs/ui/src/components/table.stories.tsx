import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import type { Key, SortDescriptor } from 'react-aria-components'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import type { ColumnSize } from '../lib/table-column-preferences.ts'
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

const MENU_LABELS = (column: string) => ({
  menu: `${column} column options`,
  sortAscending: 'Sort ascending',
  sortDescending: 'Sort descending',
  resize: 'Resize column',
  hide: 'Hide column',
})

// A table whose columns can be resized, each by its end, or from its menu, which hides it
// too, as a page's list of items does.
function ResizableItems({
  onResizeEnd,
  onHide,
}: {
  onResizeEnd?: (widths: Map<Key, ColumnSize>) => void
  onHide?: (column: string) => void
}) {
  const [sort, setSort] = useState<SortDescriptor>({
    column: 'name',
    direction: 'ascending',
  })
  return (
    <Table
      aria-label="Items"
      sortDescriptor={sort}
      onSortChange={setSort}
      resizing={onResizeEnd === undefined ? {} : { onResizeEnd }}
    >
      <TableHeader>
        <TableHead
          id="name"
          isRowHeader
          allowsSorting
          allowsResizing
          minWidth={120}
          menuLabels={MENU_LABELS('Name')}
        >
          Name
        </TableHead>
        <TableHead
          id="rank"
          allowsSorting
          allowsResizing
          minWidth={80}
          menuLabels={MENU_LABELS('Rank')}
          {...(onHide === undefined
            ? {}
            : {
                onHide: () => {
                  onHide('rank')
                },
              })}
        >
          Rank
        </TableHead>
        <TableHead id="notes" allowsResizing minWidth={80}>
          Notes
        </TableHead>
      </TableHeader>
      <TableBody items={ITEMS}>
        {(item) => (
          <TableRow>
            <TableCell>{item.name}</TableCell>
            <TableCell>{item.rank}</TableCell>
            <TableCell>
              Fragile, and to be kept dry, away from the sun.
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  )
}

export const ResizableColumns: Story = {
  render: () => <ResizableItems />,
}

// What the stories below are told, as their table's columns change.
const resizeEnded = fn()
const hidden = fn()

export const ResizedWithThePointer: Story = {
  render: () => <ResizableItems onResizeEnd={resizeEnded} />,
  play: async ({ canvasElement }) => {
    resizeEnded.mockClear()
    const name = within(canvasElement).getByRole('columnheader', {
      name: /^Name/,
    })
    const before = name.getBoundingClientRect().width
    const resizer = name.querySelector('[data-resizable-direction]')
    if (!(resizer instanceof HTMLElement)) {
      throw new Error('The Name column has no resizer.')
    }
    const box = resizer.getBoundingClientRect()
    const x = box.left + box.width / 2
    const y = box.top + box.height / 2

    // As a mouse does, which React Aria follows on the window once it's pressed.
    const at = (clientX: number) => ({
      bubbles: true,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      clientX,
      clientY: y,
    })
    resizer.dispatchEvent(new PointerEvent('pointerdown', at(x)))
    window.dispatchEvent(new PointerEvent('pointermove', at(x - 40)))
    window.dispatchEvent(new PointerEvent('pointerup', at(x - 40)))

    await waitFor(() =>
      expect(name.getBoundingClientRect().width).toBeLessThan(before - 20),
    )
    await expect(resizeEnded).toHaveBeenCalled()
  },
}

export const ResizedWithTheKeyboard: Story = {
  render: () => <ResizableItems />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const name = canvas.getByRole('columnheader', { name: /^Name/ })
    const before = name.getBoundingClientRect().width

    await userEvent.click(
      canvas.getByRole('button', { name: 'Name column options' }),
    )
    await userEvent.click(
      within(document.body).getByRole('menuitem', { name: 'Resize column' }),
    )
    await waitFor(() =>
      expect(document.activeElement).toHaveAccessibleName('Resize column Name'),
    )
    await userEvent.keyboard('{ArrowRight}{ArrowRight}{Enter}')

    await expect(name.getBoundingClientRect().width).toBeGreaterThan(before)
  },
}

export const SortedFromAColumnsMenu: Story = {
  render: () => <ResizableItems />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.click(
      canvas.getByRole('button', { name: 'Name column options' }),
    )
    await userEvent.click(
      within(document.body).getByRole('menuitem', { name: 'Sort descending' }),
    )

    await expect(
      canvas.getByRole('columnheader', { name: /^Name/ }),
    ).toHaveAttribute('aria-sort', 'descending')
  },
}

export const HiddenFromAColumnsMenu: Story = {
  render: () => <ResizableItems onHide={hidden} />,
  play: async ({ canvasElement }) => {
    hidden.mockClear()
    const canvas = within(canvasElement)

    await userEvent.click(
      canvas.getByRole('button', { name: 'Rank column options' }),
    )
    await userEvent.click(
      within(document.body).getByRole('menuitem', { name: 'Hide column' }),
    )

    await expect(hidden).toHaveBeenCalledWith('rank')
  },
}

// Since the Name column can't be hidden, its menu doesn't offer it.
export const AColumnThatCantBeHidden: Story = {
  render: () => <ResizableItems />,
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', {
        name: 'Name column options',
      }),
    )

    await expect(
      within(document.body).queryByRole('menuitem', { name: 'Hide column' }),
    ).toBeNull()
  },
}
