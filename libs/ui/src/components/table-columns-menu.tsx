import type { Ref } from 'react'
import type { Key } from 'react-aria-components'
import { Button } from './button.tsx'
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './dropdown-menu.tsx'
import { ColumnsIcon, ExpandIcon, ResetIcon } from './icons.tsx'

/** A column, as the menu lists it. */
interface TableColumnChoice {
  id: string
  /** What the column holds, as its header says. */
  label: string
  /** Whether the user can hide it, which they can, unless it says otherwise. */
  isHideable?: boolean
}

// The ID of the menu's reset item, which no column has, since a column's is its field's.
const RESET = '~reset'

/**
 * A button, named `label`, that opens a menu of the table's columns, each checked while
 * it's shown, which choosing shows or hides, without closing the menu. One that can't be
 * hidden is checked, and can't be chosen. Below them, an item named `resetLabel` puts
 * back each column's default, while `canReset`.
 */
function TableColumnsMenu({
  ref,
  label,
  columns,
  visibleIds,
  onVisibleIdsChange,
  resetLabel,
  canReset,
  onReset,
}: {
  /** The button's, so that the page can focus it, such as once a reset button goes. */
  ref?: Ref<HTMLButtonElement>
  label: string
  columns: readonly TableColumnChoice[]
  visibleIds: ReadonlySet<string>
  onVisibleIdsChange: (ids: Set<Key>) => void
  resetLabel: string
  canReset: boolean
  onReset: () => void
}) {
  return (
    <DropdownMenuTrigger>
      <Button ref={ref} variant="outline">
        <ColumnsIcon />
        {label}
        <ExpandIcon />
      </Button>
      <DropdownMenu placement="bottom end" className="w-56">
        <DropdownMenuGroup
          aria-label={label}
          selectionMode="multiple"
          selectedKeys={visibleIds}
          onSelectionChange={(keys) => {
            // A multiple choice is never "all", which only a select-all control gives.
            if (keys !== 'all') {
              onVisibleIdsChange(new Set(keys))
            }
          }}
        >
          {columns.map((column) => (
            <DropdownMenuItem
              key={column.id}
              id={column.id}
              isDisabled={column.isHideable === false}
            >
              {column.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          id={RESET}
          textValue={resetLabel}
          isDisabled={!canReset}
          onAction={onReset}
        >
          <ResetIcon />
          {resetLabel}
        </DropdownMenuItem>
      </DropdownMenu>
    </DropdownMenuTrigger>
  )
}

export { TableColumnsMenu, type TableColumnChoice }
