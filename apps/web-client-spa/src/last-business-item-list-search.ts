import { useState } from 'react'
import {
  type BusinessItemListSearch,
  parseListSearch,
} from './business-item-list.ts'

// For the tab alone, as `sessionStorage` is, so that another tab keeps its own view.
const STORAGE_KEY = 'businessItems.listSearch'

/**
 * Keeps the list's sort and filters, as the user last chose them in the tab, so that a
 * page below the list leads back to it as they left it.
 */
export function rememberListSearch(search: BusinessItemListSearch): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(search))
  } catch {
    // As `lastListSearch` says.
  }
}

/**
 * The list's sort and filters, as the user last chose them in the tab, or none. It's
 * read once, when the component mounts, since the list can't change meanwhile.
 */
export function useLastListSearch(): BusinessItemListSearch {
  const [search] = useState(lastListSearch)
  return search
}

/**
 * The list's sort and filters, as `rememberListSearch` kept them, read as the URL's are,
 * so that anything that's no longer valid is left out.
 *
 * A browser can refuse storage, such as for a site whose data the user blocks. The list
 * then comes back unsorted and unfiltered.
 */
export function lastListSearch(): BusinessItemListSearch {
  try {
    const stored = window.sessionStorage.getItem(STORAGE_KEY)
    const parsed: unknown = stored === null ? null : JSON.parse(stored)
    return isRecord(parsed) ? parseListSearch(parsed) : {}
  } catch {
    return {}
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
