import { afterEach, expect, it } from 'vitest'
import { readColorScheme, saveColorScheme } from '../src/lib/color-scheme.ts'

// This project's browser prefers the light scheme, as Playwright's does by default.
afterEach(() => {
  window.localStorage.clear()
  document.documentElement.classList.remove('dark')
})

it('follows the OS until the user chooses', () => {
  expect(readColorScheme()).toBe('system')
})

it('applies and remembers a choice of dark', () => {
  saveColorScheme('dark')

  expect(document.documentElement.classList).toContain('dark')
  expect(readColorScheme()).toBe('dark')
})

it('applies and remembers a choice of light', () => {
  saveColorScheme('dark')
  saveColorScheme('light')

  expect(document.documentElement.classList).not.toContain('dark')
  expect(readColorScheme()).toBe('light')
})

it('follows the OS again once the user chooses the system scheme', () => {
  saveColorScheme('dark')
  saveColorScheme('system')

  expect(document.documentElement.classList).not.toContain('dark')
  expect(readColorScheme()).toBe('system')
  expect(window.localStorage.length).toBe(0)
})

it('ignores a saved value it doesn’t know', () => {
  window.localStorage.setItem('colorScheme', 'sepia')

  expect(readColorScheme()).toBe('system')
})
