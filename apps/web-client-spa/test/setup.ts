import { afterEach } from 'vitest'
// So that axe checks color contrast against the styles that users get.
import '../src/styles.css'

// What the web client keeps in the browser, such as the user's colour scheme, or the
// list's last search, would otherwise carry from one test to the next.
afterEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  document.documentElement.classList.remove('dark')
})
