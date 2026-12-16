import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { useTableColumns } from '../hooks/use-table-columns.ts'
import { TableColumnsMenu } from './table-columns-menu.tsx'

const STORAGE_KEY = 'stories.tableColumnsMenu.columns'

const COLUMNS = [
  { id: 'name', label: 'Name', isHideable: false },
  { id: 'rank', label: 'Rank' },
  { id: 'createdAt', label: 'Added', isHiddenByDefault: true },
]

// The menu as a table's toolbar uses it, with the columns that it shows listed beside it.
function Columns() {
  const columns = useTableColumns(STORAGE_KEY, COLUMNS)
  return (
    <div className="flex flex-col items-start gap-3">
      <TableColumnsMenu
        label="Columns"
        columns={COLUMNS}
        visibleIds={columns.visibleIds}
        onVisibleIdsChange={columns.setVisibleIds}
        resetLabel="Reset columns"
        canReset={columns.isChanged}
        onReset={columns.reset}
      />
      <p data-testid="shown">{[...columns.visibleIds].join(', ')}</p>
    </div>
  )
}

const meta = {
  component: Columns,
  // Each story starts with the columns' defaults.
  beforeEach: () => {
    window.localStorage.removeItem(STORAGE_KEY)
  },
} satisfies Meta<typeof Columns>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Opened: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Columns' }),
    )

    const menu = within(document.body).getByRole('menu')
    await expect(
      within(menu).getByRole('menuitemcheckbox', { name: 'Name' }),
    ).toHaveAttribute('aria-checked', 'true')
    await expect(
      within(menu).getByRole('menuitemcheckbox', { name: 'Name' }),
    ).toHaveAttribute('aria-disabled', 'true')
    await expect(
      within(menu).getByRole('menuitemcheckbox', { name: 'Added' }),
    ).toHaveAttribute('aria-checked', 'false')
    await expect(
      within(menu).getByRole('menuitem', { name: 'Reset columns' }),
    ).toHaveAttribute('aria-disabled', 'true')
  },
}

export const ShowsAndHidesColumns: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Columns' }))
    const menu = within(document.body).getByRole('menu')

    await userEvent.click(
      within(menu).getByRole('menuitemcheckbox', { name: 'Added' }),
    )
    await userEvent.click(
      within(menu).getByRole('menuitemcheckbox', { name: 'Rank' }),
    )

    // The menu stays open for another choice.
    await expect(
      within(menu).getByRole('menuitemcheckbox', { name: 'Added' }),
    ).toHaveAttribute('aria-checked', 'true')
    await expect(canvas.getByTestId('shown')).toHaveTextContent(
      'name, createdAt',
    )
    await expect(
      JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null'),
    ).toEqual({ shown: ['createdAt'], hidden: ['rank'], widths: {} })
  },
}

export const ResetsTheColumns: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Columns' }))
    const menu = within(document.body).getByRole('menu')
    await userEvent.click(
      within(menu).getByRole('menuitemcheckbox', { name: 'Rank' }),
    )

    await userEvent.click(
      within(menu).getByRole('menuitem', { name: 'Reset columns' }),
    )

    await waitFor(() =>
      expect(canvas.getByTestId('shown')).toHaveTextContent('name, rank'),
    )
    await expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull()
  },
}
