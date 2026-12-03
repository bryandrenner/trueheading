/*
 * Puts the `dark` class on the root element when the user has chosen the dark colour
 * scheme, or, without a choice of their own, while the OS prefers it. That class is what
 * `theme.css`'s `.dark` tokens and Tailwind's `dark:` variant key on.
 *
 * A page loads this as a classic script, first in its `<head>`, rather than as a module,
 * so that it runs before the first paint, and a dark page never flashes light. It's a
 * file of its own because the pages' Content Security Policy blocks inline scripts.
 *
 * The user's choice is saved by `src/lib/color-scheme.ts`, which applies it to its own
 * page. The two must agree on the storage key and its values, since this can't import it.
 */
{
  const STORAGE_KEY = 'colorScheme'
  const darkQuery = window.matchMedia('(prefers-color-scheme: dark)')

  // A browser can refuse storage, such as for a site whose data the user blocks.
  const savedChoice = () => {
    try {
      return window.localStorage.getItem(STORAGE_KEY)
    } catch {
      return null
    }
  }

  const applyColorScheme = () => {
    const choice = savedChoice()
    document.documentElement.classList.toggle(
      'dark',
      choice === 'dark' || (choice !== 'light' && darkQuery.matches),
    )
  }

  applyColorScheme()
  darkQuery.addEventListener('change', applyColorScheme)
  // So that a choice made in another of the browser's tabs applies here too.
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      applyColorScheme()
    }
  })
}
