import { cn } from 'cn'
import {
  Cell as CellPrimitive,
  type CellProps,
  Column as ColumnPrimitive,
  type ColumnProps,
  Row as RowPrimitive,
  type RowProps,
  Table as TablePrimitive,
  TableBody as TableBodyPrimitive,
  type TableBodyProps,
  TableHeader as TableHeaderPrimitive,
  type TableHeaderProps,
  type TableProps,
} from 'react-aria-components'

// The registry's aria-vega `table`, whose column also shows how it's sorted. React Aria
// makes it a grid, which the arrow keys move through, and announces each sort. It scrolls
// sideways on its own when it's wider than the page, such as on a phone.
function Table({
  className,
  ...props
}: Omit<TableProps, 'className'> & { className?: string }) {
  return (
    <div
      data-slot="table-container"
      className="relative w-full overflow-x-auto"
    >
      <TablePrimitive
        data-slot="table"
        className={cn('w-full caption-bottom text-sm tabular-nums', className)}
        {...props}
      />
    </div>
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

function TableHead({
  className,
  children,
  ...props
}: Omit<ColumnProps, 'className' | 'children'> & {
  /** What the column holds. */
  children: string
  className?: string
}) {
  return (
    <ColumnPrimitive
      data-slot="table-head"
      className={cn(
        'h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-foreground data-allows-sorting:cursor-pointer',
        className,
      )}
      {...props}
    >
      {({ allowsSorting, sortDirection }) => (
        <span className="inline-flex items-center gap-1">
          {children}
          {allowsSorting ? (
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
                'size-3.5',
                sortDirection === undefined && 'invisible',
                sortDirection === 'descending' && 'rotate-180',
              )}
            >
              <path d="m18 15-6-6-6 6" />
            </svg>
          ) : null}
        </span>
      )}
    </ColumnPrimitive>
  )
}

function TableCell({
  className,
  ...props
}: Omit<CellProps, 'className'> & { className?: string }) {
  return (
    <CellPrimitive
      data-slot="table-cell"
      className={cn('p-2 align-middle whitespace-nowrap', className)}
      {...props}
    />
  )
}

export { Table, TableBody, TableCell, TableHead, TableHeader, TableRow }
