import { afterEach } from 'vitest'
// So that axe checks color contrast against the styles that users get.
import '../src/styles.css'

// What the app shell keeps in the browser, such as the user's colour scheme, would
// otherwise carry from one test to the next.
afterEach(() => {
  window.localStorage.clear()
  document.documentElement.classList.remove('dark')
})
