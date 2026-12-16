import { Button } from '@workspace/ui/components/button'
import { ResetIcon } from '@workspace/ui/components/icons'
import { TableColumnsMenu } from '@workspace/ui/components/table-columns-menu'
import type { TableColumns } from '@workspace/ui/hooks/use-table-columns'
import { type ReactNode, useRef } from 'react'
import { useIntl } from 'react-intl'
import type { DataColumn } from './data-column.ts'
import { tableMessages } from './table-messages.ts'

/**
 * The line above a `DataTable`: its `status`, such as how many items it shows, then, at
 * the end of the line, while the table is shown, the menu of its columns. Once the user
 * has changed them, a button beside the menu resets them.
 */
export function TableToolbar<T>({
  status,
  columns,
  tableColumns,
  isTableShown,
}: {
  status: ReactNode
  columns: readonly DataColumn<T>[]
  tableColumns: TableColumns
  /** Whether the table is shown, which it isn't while there's nothing to list. */
  isTableShown: boolean
}) {
  const intl = useIntl()
  const columnsMenu = useRef<HTMLButtonElement>(null)

  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2">
      {status}
      {isTableShown ? (
        <div className="ml-auto flex flex-wrap items-center gap-3">
          {tableColumns.isChanged ? (
            <Button
              variant="outline"
              onPress={() => {
                tableColumns.reset()
                // The button goes, and would take the focus with it.
                columnsMenu.current?.focus()
              }}
            >
              <ResetIcon />
              {intl.formatMessage(tableMessages.resetTable)}
            </Button>
          ) : null}
          <TableColumnsMenu
            ref={columnsMenu}
            label={intl.formatMessage(tableMessages.columns)}
            columns={columns}
            visibleIds={tableColumns.visibleIds}
            onVisibleIdsChange={tableColumns.setVisibleIds}
            resetLabel={intl.formatMessage(tableMessages.resetColumns)}
            canReset={tableColumns.isChanged}
            onReset={tableColumns.reset}
          />
        </div>
      ) : null}
    </div>
  )
}
