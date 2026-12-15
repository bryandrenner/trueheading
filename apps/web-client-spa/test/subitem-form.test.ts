import { describe, expect, it } from 'vitest'
import type { Subitem } from '../src/subitems/subitem.ts'
import {
  EMPTY_VALUES,
  editedFields,
  hasEdits,
  type SubitemValues,
  toRequest,
  toUpdateRequest,
  toValues,
} from '../src/subitems/subitem-form.ts'
import { SUBITEM } from './support/stub-api.ts'

const VALID: SubitemValues = {
  canonicalId: ' march-delivery ',
  name: ' March delivery ',
  month: '3',
  year: '2027',
}

describe('adding a subitem', () => {
  it('sends its month as a year and a month, each padded', () => {
    expect(toRequest({ ...VALID, month: '3', year: '207' })).toEqual({
      canonicalId: 'march-delivery',
      name: 'March delivery',
      month: '0207-03',
    })
  })
})

describe('editing a subitem', () => {
  it('starts with what the subitem has, its month taken apart', () => {
    expect(toValues(SUBITEM)).toEqual({
      canonicalId: 'march-delivery',
      name: 'March delivery',
      month: '3',
      year: '2027',
    })
  })

  it('starts with a year as a user types it, without its leading zeros', () => {
    expect(toValues({ ...SUBITEM, month: '0207-11' })).toMatchObject({
      month: '11',
      year: '207',
    })
  })

  it('sends every field but the canonical ID, which the subitem keeps', () => {
    expect(
      toUpdateRequest({ ...VALID, canonicalId: 'april-delivery' }),
    ).toEqual({ name: 'March delivery', month: '2027-03' })
  })

  it('finds no edits in what the subitem has', () => {
    expect(editedFields(toValues(SUBITEM), SUBITEM)).toEqual([])
  })

  it('finds each field that differs, ignoring spaces around text, with the month and year as its month', () => {
    const subitem: Subitem = { ...SUBITEM, name: 'March delivery' }

    expect(editedFields({ ...VALID, name: 'Late' }, subitem)).toEqual(['name'])
    expect(editedFields({ ...VALID, month: '4' }, subitem)).toEqual(['month'])
    expect(editedFields({ ...VALID, year: '2028' }, subitem)).toEqual(['month'])
    expect(
      editedFields({ ...VALID, name: 'Late', year: '2028' }, subitem),
    ).toEqual(['name', 'month'])
  })
})

describe('whether a form has edits', () => {
  it('has none as it started, nor for spaces around text, which saving trims', () => {
    expect(hasEdits(VALID, VALID)).toBe(false)
    expect(hasEdits({ ...VALID, name: 'March delivery' }, VALID)).toBe(false)
    expect(hasEdits(EMPTY_VALUES, EMPTY_VALUES)).toBe(false)
  })

  it.each(['canonicalId', 'name', 'month', 'year'] as const)(
    'has some for its %s changed',
    (field) => {
      expect(hasEdits({ ...VALID, [field]: '1' }, VALID)).toBe(true)
    },
  )
})
