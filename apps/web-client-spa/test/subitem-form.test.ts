import { describe, expect, it } from 'vitest'
import type { Subitem } from '../src/subitems/subitem.ts'
import {
  EMPTY_VALUES,
  editedFields,
  fieldErrorCodes,
  hasEdits,
  type SubitemValues,
  toRequest,
  toUpdateRequest,
  toValues,
} from '../src/subitems/subitem-form.ts'
import { SUBITEM } from './support/stub-api.ts'

const VALID: SubitemValues = {
  draft: false,
  canonicalId: ' march-delivery ',
  name: ' March delivery ',
  month: '3',
  year: '2027',
}

const DRAFT: Subitem = {
  ...SUBITEM,
  draft: true,
  canonicalId: null,
  name: 'Sketch',
  month: null,
}

describe('adding a subitem', () => {
  it('sends its month as a year and a month, each padded', () => {
    expect(toRequest({ ...VALID, month: '3', year: '207' })).toEqual({
      canonicalId: 'march-delivery',
      name: 'March delivery',
      month: '0207-03',
      draft: false,
    })
  })

  it('sends a draft’s empty fields as none', () => {
    expect(toRequest({ ...EMPTY_VALUES, draft: true, name: ' ' })).toEqual({
      canonicalId: null,
      name: null,
      month: null,
      draft: true,
    })
  })
})

describe('a subitem’s mistakes', () => {
  it('include each empty field, which a finished subitem requires', () => {
    expect(fieldErrorCodes(EMPTY_VALUES)).toEqual({
      canonicalId: 'required',
      name: 'required',
      month: 'required',
      year: 'required',
    })
  })

  it('leave out a draft’s empty fields', () => {
    expect(fieldErrorCodes({ ...EMPTY_VALUES, draft: true })).toEqual({})
  })

  it('include what a draft has that a finished subitem couldn’t', () => {
    expect(
      fieldErrorCodes({ ...EMPTY_VALUES, draft: true, canonicalId: '-x' }),
    ).toEqual({ canonicalId: 'invalid' })
  })

  // Since the API takes them together, as the month.
  it('require a draft’s year with its month of the year, and its month with its year', () => {
    expect(
      fieldErrorCodes({ ...EMPTY_VALUES, draft: true, month: '3' }),
    ).toEqual({ year: 'required' })
    expect(
      fieldErrorCodes({ ...EMPTY_VALUES, draft: true, year: '2027' }),
    ).toEqual({ month: 'required' })
  })
})

describe('editing a subitem', () => {
  it('starts with what the subitem has, its month taken apart', () => {
    expect(toValues(SUBITEM)).toEqual({
      draft: false,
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

  it('starts with what a draft leaves out as empty', () => {
    expect(toValues(DRAFT)).toEqual({
      draft: true,
      canonicalId: '',
      name: 'Sketch',
      month: '',
      year: '',
    })
  })

  it('sends every field of a finished subitem but its canonical ID, which it keeps', () => {
    expect(
      toUpdateRequest({ ...VALID, canonicalId: 'april-delivery' }, SUBITEM),
    ).toEqual({ name: 'March delivery', month: '2027-03', draft: false })
  })

  it('sends a draft’s canonical ID, which may change, or none', () => {
    expect(toUpdateRequest(VALID, DRAFT)).toEqual({
      canonicalId: 'march-delivery',
      name: 'March delivery',
      month: '2027-03',
      draft: false,
    })
    expect(toUpdateRequest({ ...EMPTY_VALUES, draft: true }, DRAFT)).toEqual({
      canonicalId: null,
      name: null,
      month: null,
      draft: true,
    })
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

  it('finds a draft’s flag, canonical ID, and emptied fields among its edits', () => {
    expect(editedFields(toValues(DRAFT), DRAFT)).toEqual([])
    expect(editedFields(VALID, DRAFT)).toEqual([
      'draft',
      'canonicalId',
      'name',
      'month',
    ])
    expect(
      editedFields({ ...toValues(SUBITEM), name: '', draft: true }, SUBITEM),
    ).toEqual(['draft', 'name'])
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

  it('has some for its draft flag changed', () => {
    expect(hasEdits({ ...VALID, draft: true }, VALID)).toBe(true)
  })
})
