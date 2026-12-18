import { defineMessages } from 'react-intl'

/** What every table's toolbar and column menus say, so that each says it the same. */
export const tableMessages = defineMessages({
  columns: {
    id: 'tables.columns',
    defaultMessage: 'Columns',
  },
  // Shown once the user has changed which columns show, or how wide they are.
  resetTable: {
    id: 'tables.resetTable',
    defaultMessage: 'Reset table',
  },
  resetColumns: {
    id: 'tables.resetColumns',
    defaultMessage: 'Reset columns',
  },
  sortAscending: {
    id: 'tables.sortAscending',
    defaultMessage: 'Sort ascending',
  },
  sortDescending: {
    id: 'tables.sortDescending',
    defaultMessage: 'Sort descending',
  },
  // Which a screen reader follows with the column's name, while it's resized.
  resizeColumn: {
    id: 'tables.resizeColumn',
    defaultMessage: 'Resize column',
  },
  hideColumn: {
    id: 'tables.hideColumn',
    defaultMessage: 'Hide column',
  },
})

/** What names a column's menu button, such as "Name column options". */
export const columnMenuMessages = defineMessages<{
  columnMenu: { column: string }
}>({
  columnMenu: {
    id: 'tables.columnMenu',
    defaultMessage: '{column} column options',
  },
})
