import type { ReactNode } from 'react'

/**
 * A column of a `DataTable`: what its header says, what each row's cell shows, and how
 * the user can change it. The user can hide it, and resize it, unless it says otherwise.
 */
export interface DataColumn<T> {
  /** Its field, as the API names it, such as `canonicalId`, which its sort uses too. */
  id: string
  /** What its header says. */
  label: string
  /** Whether a row is announced by its cell, as by an item's canonical ID. */
  isRowHeader?: boolean
  isHideable?: boolean
  isHiddenByDefault?: boolean
  allowsSorting?: boolean
  allowsResizing?: boolean
  /** The narrowest that the user can make it, in pixels. */
  minWidth: number
  /** What a row's cell shows of its item. */
  cell: (item: T) => ReactNode
}
