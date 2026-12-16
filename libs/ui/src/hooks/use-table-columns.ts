import { useState } from 'react'
import type { Key } from 'react-aria-components'
import {
  type ColumnDefault,
  type ColumnPreferences,
  type ColumnSize,
  DEFAULT_COLUMN_PREFERENCES,
  hasColumnPreferences,
  readColumnPreferences,
  visibleColumnIds,
  withColumnWidths,
  withVisibleColumns,
  writeColumnPreferences,
} from '../lib/table-column-preferences.ts'

/** A table's columns, as its user has chosen to show and size them. */
export interface TableColumns {
  /** The IDs of the columns that the table shows. */
  visibleIds: ReadonlySet<string>
  /** The width, in pixels, of each column that the user has resized. */
  widths: Readonly<Record<string, number>>
  /** Whether any column differs from its default, so that the table can be reset. */
  isChanged: boolean
  /** Shows those columns, and hides the others, except those that can't be hidden. */
  setVisibleIds: (ids: Iterable<Key>) => void
  /** Hides the column. */
  hide: (id: string) => void
  /** Sizes the columns, as React Aria gives their widths while the user resizes one. */
  resize: (widths: ReadonlyMap<Key, ColumnSize>) => void
  /** Sizes the columns, and keeps their widths, once the user stops resizing one. */
  finishResize: (widths: ReadonlyMap<Key, ColumnSize>) => void
  /** Puts back each column's default, and forgets the user's preferences. */
  reset: () => void
}

/**
 * Which of a table's columns it shows, and how wide each is, as its user chose, kept in
 * this browser under `storageKey`, for every tab and visit. It's read once, when the table
 * mounts.
 *
 * @example
 * const columns = useTableColumns('items.list.columns', [
 *   { id: 'name', isHideable: false },
 *   { id: 'createdAt', isHiddenByDefault: true },
 * ])
 */
export function useTableColumns(
  storageKey: string,
  columns: readonly ColumnDefault[],
): TableColumns {
  const [preferences, setPreferences] = useState(() =>
    readColumnPreferences(storageKey, columns),
  )

  function keep(next: ColumnPreferences) {
    setPreferences(next)
    writeColumnPreferences(storageKey, next)
  }

  const visibleIds = visibleColumnIds(columns, preferences)
  return {
    visibleIds,
    widths: preferences.widths,
    isChanged: hasColumnPreferences(preferences),
    setVisibleIds: (ids) => {
      keep(withVisibleColumns(columns, preferences, ids))
    },
    hide: (id) => {
      keep(
        withVisibleColumns(
          columns,
          preferences,
          [...visibleIds].filter((visible) => visible !== id),
        ),
      )
    },
    // Kept by `finishResize`, once the user stops, rather than at each move.
    resize: (widths) => {
      setPreferences(withColumnWidths(preferences, widths))
    },
    finishResize: (widths) => {
      keep(withColumnWidths(preferences, widths))
    },
    reset: () => {
      keep(DEFAULT_COLUMN_PREFERENCES)
    },
  }
}
