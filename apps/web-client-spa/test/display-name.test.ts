import { describe, expect, it } from 'vitest'
import {
  DISPLAY_NAME_MAX_LENGTH,
  isValidDisplayName,
} from '../src/account/display-name.ts'

describe('isValidDisplayName', () => {
  it.each([
    ['Ada'],
    ['  Ada Lovelace  '],
    ['a'.repeat(DISPLAY_NAME_MAX_LENGTH)],
    // Trimmed before it's counted.
    [` ${'a'.repeat(DISPLAY_NAME_MAX_LENGTH)} `],
  ])('takes %j', (value) => {
    expect(isValidDisplayName(value)).toBe(true)
  })

  it.each([
    [''],
    ['   '],
    ['Ada\nLovelace'],
    ['Ada\tLovelace'],
    ['a'.repeat(DISPLAY_NAME_MAX_LENGTH + 1)],
  ])('refuses %j', (value) => {
    expect(isValidDisplayName(value)).toBe(false)
  })
})
