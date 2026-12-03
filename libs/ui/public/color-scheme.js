/*
 * Puts the `dark` class on the root element while the OS prefers a dark colour scheme,
 * which is what `theme.css`'s `.dark` tokens and Tailwind's `dark:` variant key on.
 *
 * A page loads this as a classic script, first in its `<head>`, rather than as a module,
 * so that it runs before the first paint, and a dark page never flashes light. It's a
 * file of its own because the pages' Content Security Policy blocks inline scripts.
 *
 * A light, dark, or system choice of the user's own would go here: read the saved choice,
 * and fall back to the OS's preference only when there's none.
 */
{
  const darkQuery = window.matchMedia('(prefers-color-scheme: dark)')
  const applyColorScheme = () => {
    document.documentElement.classList.toggle('dark', darkQuery.matches)
  }

  applyColorScheme()
  darkQuery.addEventListener('change', applyColorScheme)
}
