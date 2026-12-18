import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@workspace/ui/components/table'
import type { TableColumns } from '@workspace/ui/hooks/use-table-columns'
import type { SortDescriptor } from 'react-aria-components'
import { useIntl } from 'react-intl'
import type { DataColumn } from './data-column.ts'
import { columnMenuMessages, tableMessages } from './table-messages.ts'

/** How a `DataTable` is sorted, and what it says when the user sorts it by a column. */
export interface DataTableSorting {
  descriptor: SortDescriptor
  onChange: (descriptor: SortDescriptor) => void
}

/**
 * Items in a table of the columns that the user chose to show, as wide as they made
 * them, as `columns` keeps them. Each column's header has a menu, of sorting it, if
 * `sorting` is given and it allows it, resizing it, and hiding it. Each row opens its
 * item, when it's clicked anywhere, or Enter is pressed on it.
 */
export function DataTable<T extends { id: string }>({
  label,
  columns,
  tableColumns,
  items,
  sorting,
  onOpen,
}: {
  /** The table's name, for assistive technology, such as its page's heading. */
  label: string
  /** Every column it can show, in their order. */
  columns: readonly DataColumn<T>[]
  /** Which of `columns` it shows, and how wide, as `useTableColumns` gives them. */
  tableColumns: TableColumns
  items: readonly T[]
  sorting?: DataTableSorting
  onOpen: (item: T) => void
}) {
  const intl = useIntl()
  // One that can't be hidden is shown, whether or not the menu of columns has it.
  const visible = columns.filter(
    (column) =>
      column.isHideable === false || tableColumns.visibleIds.has(column.id),
  )

  return (
    <Table
      aria-label={label}
      {...(sorting === undefined
        ? {}
        : {
            sortDescriptor: sorting.descriptor,
            onSortChange: sorting.onChange,
          })}
      resizing={{
        onResize: tableColumns.resize,
        onResizeEnd: tableColumns.finishResize,
      }}
    >
      {/* React Aria renders a column again only when its dependencies change. */}
      <TableHeader columns={visible} dependencies={[tableColumns.widths]}>
        {(column) => (
          <TableHead
            id={column.id}
            isRowHeader={column.isRowHeader === true}
            allowsSorting={
              sorting !== undefined && column.allowsSorting === true
            }
            allowsResizing={column.allowsResizing !== false}
            // A fraction of what's left, until the user resizes it.
            width={tableColumns.widths[column.id] ?? '1fr'}
            minWidth={column.minWidth}
            menuLabels={{
              menu: intl.formatMessage(columnMenuMessages.columnMenu, {
                column: column.label,
              }),
              sortAscending: intl.formatMessage(tableMessages.sortAscending),
              sortDescending: intl.formatMessage(tableMessages.sortDescending),
              resize: intl.formatMessage(tableMessages.resizeColumn),
              hide: intl.formatMessage(tableMessages.hideColumn),
            }}
            {...(column.isHideable === false
              ? {}
              : {
                  onHide: () => {
                    tableColumns.hide(column.id)
                  },
                })}
          >
            {column.label}
          </TableHead>
        )}
      </TableHeader>
      <TableBody items={items} dependencies={[visible]}>
        {(item) => (
          <TableRow
            columns={visible}
            onAction={() => {
              onOpen(item)
            }}
          >
            {(column) => <TableCell>{column.cell(item)}</TableCell>}
          </TableRow>
        )}
      </TableBody>
    </Table>
  )
}
