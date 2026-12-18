import type { ColumnProps, Key } from 'react-aria-components'

/**
 * A column's width, as React Aria gives it: in pixels, a percentage, or a fraction of the
 * table. React Aria's own type is in React Stately, which `ui` doesn't depend on.
 */
export type ColumnSize = NonNullable<ColumnProps['width']>

/** A table's column, as far as its user's preferences are concerned. */
export interface ColumnDefault {
  id: string
  /** Whether the user can hide it, which they can, unless it says otherwise. */
  isHideable?: boolean
  /** Whether it starts hidden, until the user shows it. */
  isHiddenByDefault?: boolean
}

/**
 * How the user has changed a table's columns from their defaults: those they've shown,
 * those they've hidden, and the width, in pixels, of each that they've resized. Only what
 * differs is kept, so that a column added later starts as its default says.
 */
export interface ColumnPreferences {
  shown: readonly string[]
  hidden: readonly string[]
  widths: Readonly<Record<string, number>>
}

/** A table whose columns are as their defaults say. */
export const DEFAULT_COLUMN_PREFERENCES: ColumnPreferences = {
  shown: [],
  hidden: [],
  widths: {},
}

/**
 * The IDs of the columns that the table shows, in their order: each that's shown by
 * default, unless the user hid it, and each hidden by default that the user showed. One
 * that the user can't hide is always shown.
 */
export function visibleColumnIds(
  columns: readonly ColumnDefault[],
  preferences: ColumnPreferences,
): Set<string> {
  return new Set(
    columns
      .filter((column) =>
        !isHideable(column)
          ? true
          : column.isHiddenByDefault === true
            ? preferences.shown.includes(column.id)
            : !preferences.hidden.includes(column.id),
      )
      .map((column) => column.id),
  )
}

/** The preferences, once the user chooses which columns to show. */
export function withVisibleColumns(
  columns: readonly ColumnDefault[],
  preferences: ColumnPreferences,
  visible: Iterable<Key>,
): ColumnPreferences {
  const chosen = new Set([...visible].map(String))
  const hideable = columns.filter(isHideable)
  return {
    ...preferences,
    shown: hideable
      .filter((column) => column.isHiddenByDefault === true)
      .filter((column) => chosen.has(column.id))
      .map((column) => column.id),
    hidden: hideable
      .filter((column) => column.isHiddenByDefault !== true)
      .filter((column) => !chosen.has(column.id))
      .map((column) => column.id),
  }
}

/**
 * The preferences, once the user resizes the columns to `widths`, as React Aria gives
 * them. A width in pixels is kept, and one that's a fraction of the table, as a column's
 * default is, is forgotten. A hidden column keeps its width for when it's shown again.
 */
export function withColumnWidths(
  preferences: ColumnPreferences,
  widths: ReadonlyMap<Key, ColumnSize>,
): ColumnPreferences {
  const kept = { ...preferences.widths }
  for (const [key, size] of widths) {
    if (typeof size === 'number') {
      kept[String(key)] = Math.round(size)
    } else {
      // A column's default width is a fraction, which follows the table's.
      // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
      delete kept[String(key)]
    }
  }
  return { ...preferences, widths: kept }
}

/** Whether the user has changed any column from its default. */
export function hasColumnPreferences(preferences: ColumnPreferences): boolean {
  return (
    preferences.shown.length > 0 ||
    preferences.hidden.length > 0 ||
    Object.keys(preferences.widths).length > 0
  )
}

/**
 * The preferences that `writeColumnPreferences` kept under `key`, for the columns that the
 * table has now, or the defaults. What's no longer a column, or isn't a preference, is
 * left out, so that a table that changes since starts with what's still true of it.
 *
 * A browser can refuse storage, such as for a site whose data the user blocks. The table
 * then starts with its defaults, and its preferences last only as long as the page.
 */
export function readColumnPreferences(
  key: string,
  columns: readonly ColumnDefault[],
): ColumnPreferences {
  try {
    const stored = window.localStorage.getItem(key)
    return stored === null
      ? DEFAULT_COLUMN_PREFERENCES
      : parseColumnPreferences(JSON.parse(stored), columns)
  } catch {
    return DEFAULT_COLUMN_PREFERENCES
  }
}

/**
 * Keeps the preferences under `key`, in this browser, for every tab and visit, or forgets
 * them, once they're the defaults.
 */
export function writeColumnPreferences(
  key: string,
  preferences: ColumnPreferences,
): void {
  try {
    if (hasColumnPreferences(preferences)) {
      window.localStorage.setItem(key, JSON.stringify(preferences))
    } else {
      window.localStorage.removeItem(key)
    }
  } catch {
    // As `readColumnPreferences` says.
  }
}

/** What `readColumnPreferences` keeps of what it reads. */
export function parseColumnPreferences(
  value: unknown,
  columns: readonly ColumnDefault[],
): ColumnPreferences {
  if (!isRecord(value)) {
    return DEFAULT_COLUMN_PREFERENCES
  }
  const hideable = new Set(columns.filter(isHideable).map(({ id }) => id))
  const known = new Set(columns.map(({ id }) => id))
  const ids = (list: unknown) =>
    Array.isArray(list)
      ? list.filter(
          (id): id is string => typeof id === 'string' && hideable.has(id),
        )
      : []
  return {
    shown: ids(value['shown']),
    hidden: ids(value['hidden']),
    widths: isRecord(value['widths'])
      ? Object.fromEntries(
          Object.entries(value['widths']).filter(
            (entry): entry is [string, number] =>
              known.has(entry[0]) &&
              typeof entry[1] === 'number' &&
              Number.isFinite(entry[1]) &&
              entry[1] > 0,
          ),
        )
      : {},
  }
}

function isHideable(column: ColumnDefault): boolean {
  return column.isHideable !== false
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
