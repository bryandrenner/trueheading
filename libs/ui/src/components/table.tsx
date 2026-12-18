import { cn } from 'cn'
import { useId } from 'react'
import {
  Cell as CellPrimitive,
  type CellProps,
  Column as ColumnPrimitive,
  type ColumnProps,
  ColumnResizer as ColumnResizerPrimitive,
  type Key,
  ResizableTableContainer as ResizableTableContainerPrimitive,
  Row as RowPrimitive,
  type RowProps,
  Table as TablePrimitive,
  TableBody as TableBodyPrimitive,
  type TableBodyProps,
  TableHeader as TableHeaderPrimitive,
  type TableHeaderProps,
  type TableProps,
} from 'react-aria-components'
import type { ColumnSize } from '../lib/table-column-preferences.ts'
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './dropdown-menu.tsx'
import {
  ColumnActionsIcon,
  HideIcon,
  ResizeIcon,
  SortAscendingIcon,
  SortDescendingIcon,
} from './icons.tsx'
import { IconButton } from './icon-button.tsx'

/** What a table says as its columns are resized, which React Aria gives their widths. */
interface TableResizing {
  /** As the user resizes a column, such as at each move of the pointer. */
  onResize?: (widths: Map<Key, ColumnSize>) => void
  /** Once the user stops resizing a column. */
  onResizeEnd?: (widths: Map<Key, ColumnSize>) => void
}

// The registry's aria-vega `table`, whose column also shows how it's sorted. React Aria
// makes it a grid, which the arrow keys move through, and announces each sort. It scrolls
// sideways on its own when it's wider than the page, such as on a phone.
//
// With `resizing`, its columns can be resized, each that allows it, and React Aria lays
// them out at fixed widths, a fraction of the table's each by default.
function Table({
  className,
  resizing,
  ...props
}: Omit<TableProps, 'className'> & {
  className?: string
  resizing?: TableResizing
}) {
  const table = (
    <TablePrimitive
      data-slot="table"
      className={cn('w-full caption-bottom text-sm tabular-nums', className)}
      {...props}
    />
  )
  return resizing === undefined ? (
    <div
      data-slot="table-container"
      className="relative w-full overflow-x-auto"
    >
      {table}
    </div>
  ) : (
    <ResizableTableContainerPrimitive
      data-slot="table-container"
      className="relative w-full overflow-x-auto"
      {...(resizing.onResize === undefined
        ? {}
        : { onResize: resizing.onResize })}
      {...(resizing.onResizeEnd === undefined
        ? {}
        : { onResizeEnd: resizing.onResizeEnd })}
    >
      {table}
    </ResizableTableContainerPrimitive>
  )
}

function TableHeader<T>({
  className,
  ...props
}: Omit<TableHeaderProps<T>, 'className'> & { className?: string }) {
  return (
    <TableHeaderPrimitive
      data-slot="table-header"
      className={cn('[&_tr]:border-b', className)}
      {...props}
    />
  )
}

function TableBody<T>({
  className,
  ...props
}: Omit<TableBodyProps<T>, 'className'> & { className?: string }) {
  return (
    <TableBodyPrimitive
      data-slot="table-body"
      className={cn('[&_tr:last-child]:border-0', className)}
      {...props}
    />
  )
}

/**
 * A row, which `onAction` makes a target of its own, such as to open what it shows: a
 * click anywhere in it, or Enter on it, calls it, and the pointer shows that it can.
 * What's inside it, such as a link or a button, still does what it does alone.
 */
function TableRow<T>({
  className,
  ...props
}: Omit<RowProps<T>, 'className'> & { className?: string }) {
  return (
    <RowPrimitive
      data-slot="table-row"
      className={cn(
        'border-b transition-colors hover:bg-muted/50',
        props.onAction !== undefined && 'cursor-pointer',
        className,
      )}
      {...props}
    />
  )
}

/** What a column's menu says, which the page gives, in the user's language. */
interface ColumnMenuLabels {
  /** The menu button's name, such as "Name column options". */
  menu: string
  sortAscending: string
  sortDescending: string
  /**
   * The menu item that resizes the column, such as "Resize column", which names its
   * resizer too, and which a screen reader follows with the column's name.
   */
  resize: string
  hide: string
}

/**
 * A column's header, which shows how it's sorted, if it allows it. With `menuLabels`, it
 * has a menu of what the column allows: sorting it, resizing it, in a table with
 * `resizing`, and hiding it, with `onHide`. Through the menu, a keyboard resizes it,
 * which then takes the arrow keys, until Enter, Escape, or Tab. A pointer resizes it by
 * dragging its end too, and sorts it by pressing it, as it does without the menu.
 */
function TableHead({
  className,
  children,
  allowsResizing = false,
  menuLabels,
  onHide,
  ...props
}: Omit<ColumnProps, 'className' | 'children'> & {
  /** What the column holds. */
  children: string
  className?: string
  /** Whether the user can resize it, in a table with `resizing`. */
  allowsResizing?: boolean
  menuLabels?: ColumnMenuLabels
  /** Hides it, from its menu. */
  onHide?: () => void
}) {
  const labelId = useId()

  // Named by its label alone, rather than its menu's and resizer's names too, which a
  // screen reader would read as it moves through the column's cells. React Aria passes
  // neither `aria-label` nor `aria-labelledby` to a column, nor sets them itself. It
  // names the resizer by its own label, then the header, whose `aria-labelledby` the
  // browser ignores there, and reads all of instead, so the resizer is pointed at the
  // label too. React leaves both, since their props don't change.
  function nameByLabel(header: HTMLElement | null) {
    if (header === null) {
      return
    }
    header.setAttribute('aria-labelledby', labelId)
    const resizer = header.querySelector('input[aria-labelledby]')
    const names = resizer?.getAttribute('aria-labelledby')
    if (resizer != null && names != null) {
      resizer.setAttribute(
        'aria-labelledby',
        names
          .split(' ')
          .map((id) => (id === header.id ? labelId : id))
          .join(' '),
      )
    }
  }

  return (
    <ColumnPrimitive
      data-slot="table-head"
      ref={nameByLabel}
      className={cn(
        'relative h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-foreground data-allows-sorting:cursor-pointer',
        className,
      )}
      {...props}
    >
      {(column) => (
        <div className="flex items-center gap-1">
          <span className="inline-flex min-w-0 items-center gap-1">
            <span id={labelId} className="truncate">
              {children}
            </span>
            {column.allowsSorting ? (
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                // Always there, so that sorting doesn't move the columns.
                className={cn(
                  'size-3.5 shrink-0',
                  column.sortDirection === undefined && 'invisible',
                  column.sortDirection === 'descending' && 'rotate-180',
                )}
              >
                <path d="m18 15-6-6-6 6" />
              </svg>
            ) : null}
          </span>
          {menuLabels === undefined ? null : (
            <ColumnMenu
              labels={menuLabels}
              {...(column.allowsSorting
                ? {
                    onSort: (direction: 'ascending' | 'descending') => {
                      column.sort(direction)
                    },
                  }
                : {})}
              {...(allowsResizing
                ? {
                    onResize: () => {
                      column.startResize()
                    },
                  }
                : {})}
              {...(onHide === undefined ? {} : { onHide })}
            />
          )}
          {allowsResizing ? (
            <ColumnResizerPrimitive
              {...(menuLabels === undefined
                ? {}
                : { 'aria-label': menuLabels.resize })}
              // A thin line at the column's end, in the middle of a wider target, which
              // shows while it's pointed at, or resized.
              className="absolute inset-y-0 right-0 w-2 cursor-col-resize touch-none border-x-[3px] border-transparent bg-clip-content outline-none data-focus-visible:bg-ring data-hovered:bg-border data-resizing:bg-ring"
            />
          ) : null}
        </div>
      )}
    </ColumnPrimitive>
  )
}

// The column header's menu, of each that the column allows.
function ColumnMenu({
  labels,
  onSort,
  onResize,
  onHide,
}: {
  labels: ColumnMenuLabels
  onSort?: (direction: 'ascending' | 'descending') => void
  onResize?: () => void
  onHide?: () => void
}) {
  if (onSort === undefined && onResize === undefined && onHide === undefined) {
    return null
  }
  return (
    <DropdownMenuTrigger>
      <IconButton
        aria-label={labels.menu}
        variant="ghost"
        size="icon-xs"
        className="ml-auto"
      >
        <ColumnActionsIcon />
      </IconButton>
      <DropdownMenu placement="bottom end" className="w-48">
        {onSort === undefined ? null : (
          <DropdownMenuItem
            textValue={labels.sortAscending}
            onAction={() => {
              onSort('ascending')
            }}
          >
            <SortAscendingIcon />
            {labels.sortAscending}
          </DropdownMenuItem>
        )}
        {onSort === undefined ? null : (
          <DropdownMenuItem
            textValue={labels.sortDescending}
            onAction={() => {
              onSort('descending')
            }}
          >
            <SortDescendingIcon />
            {labels.sortDescending}
          </DropdownMenuItem>
        )}
        {onResize === undefined ? null : (
          <DropdownMenuItem textValue={labels.resize} onAction={onResize}>
            <ResizeIcon />
            {labels.resize}
          </DropdownMenuItem>
        )}
        {onHide === undefined ? null : (
          <DropdownMenuItem textValue={labels.hide} onAction={onHide}>
            <HideIcon />
            {labels.hide}
          </DropdownMenuItem>
        )}
      </DropdownMenu>
    </DropdownMenuTrigger>
  )
}

function TableCell({
  className,
  ...props
}: Omit<CellProps, 'className'> & { className?: string }) {
  return (
    <CellPrimitive
      data-slot="table-cell"
      // Clipped, with an ellipsis, when a resized column is narrower than what it holds,
      // within its padding, which a focus ring inside it still fits in.
      className={cn(
        'overflow-hidden p-2 align-middle text-ellipsis whitespace-nowrap',
        className,
      )}
      {...props}
    />
  )
}

export {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  type ColumnMenuLabels,
  type TableResizing,
}
