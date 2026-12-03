import { useSyncExternalStore } from 'react'

// The user's own choice of colour scheme, which `public/color-scheme.js` applies before
// the first paint, and this applies once they change it. That script is a classic one,
// which can't import this, so the two must agree on the storage key and its values.
//
// The choice is kept in the browser, for this origin alone, so it applies to the GUI
// it's made in, and not to the others, which are on origins of their own.

/** Light, dark, or whichever the OS prefers, which is the default. */
export type ColorScheme = 'system' | 'light' | 'dark'

/** Each colour scheme, in the order that a choice of them lists them. */
export const COLOR_SCHEMES: readonly ColorScheme[] = ['system', 'light', 'dark']

const STORAGE_KEY = 'colorScheme'
const DARK_QUERY = '(prefers-color-scheme: dark)'
// So that each `useColorScheme` on the page learns of a choice made through another,
// since the `storage` event reaches only the browser's other tabs.
const CHANGE_EVENT = 'colorschemechange'

/** The user's choice, as `useColorScheme` gives it, and a way to change it. */
export function useColorScheme(): [ColorScheme, (scheme: ColorScheme) => void] {
  return [
    useSyncExternalStore(subscribe, readColorScheme, () => 'system'),
    saveColorScheme,
  ]
}

/** The user's saved choice, or `system` without one. */
export function readColorScheme(): ColorScheme {
  const saved = readStorage()
  return saved === 'light' || saved === 'dark' ? saved : 'system'
}

/**
 * Saves the user's choice, and applies it to the page at once. Choosing `system`
 * forgets their choice, so that the page follows the OS again.
 */
export function saveColorScheme(scheme: ColorScheme): void {
  writeStorage(scheme === 'system' ? null : scheme)
  document.documentElement.classList.toggle(
    'dark',
    scheme === 'dark' ||
      (scheme === 'system' && window.matchMedia(DARK_QUERY).matches),
  )
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange)
  window.addEventListener(CHANGE_EVENT, onChange)
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(CHANGE_EVENT, onChange)
  }
}

// A browser can refuse storage, such as for a site whose data the user blocks. The
// choice then lasts only as long as the page.
function readStorage() {
  try {
    return window.localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function writeStorage(value: string | null) {
  try {
    if (value === null) {
      window.localStorage.removeItem(STORAGE_KEY)
    } else {
      window.localStorage.setItem(STORAGE_KEY, value)
    }
  } catch {
    // As `readStorage` says.
  }
}
