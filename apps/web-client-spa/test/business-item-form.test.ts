import { parseZonedDateTime } from '@internationalized/date'
import { describe, expect, it } from 'vitest'
import {
  type BusinessItemValues,
  EMPTY_VALUES,
  fieldErrorCodes,
  toRequest,
} from '../src/business-item-form.ts'

const VALID: BusinessItemValues = {
  canonicalId: ' widget-1 ',
  name: ' Widget ',
  start: parseZonedDateTime('2026-11-17T09:30[America/Chicago]'),
  end: parseZonedDateTime('2026-11-17T11:30[America/Chicago]'),
  measure: '12.5',
  rank: '3',
  tier: 'B',
  notes: '',
}

describe('the BusinessItem schema', () => {
  it('finds nothing wrong with every field filled in', () => {
    expect(fieldErrorCodes(VALID)).toEqual({})
  })

  it('requires every field but the notes', () => {
    expect(fieldErrorCodes(EMPTY_VALUES)).toEqual({
      canonicalId: 'required',
      name: 'required',
      start: 'required',
      end: 'required',
      measure: 'required',
      rank: 'required',
      tier: 'required',
    })
  })

  it.each([
    ['canonicalId', '-widget', 'invalid'],
    ['canonicalId', 'w'.repeat(65), 'invalid'],
    ['canonicalId', 'TRASH', 'reserved'],
    ['name', 'Two\nlines', 'invalid'],
    ['name', 'n'.repeat(201), 'invalid'],
    ['measure', '1e3', 'invalid'],
    ['measure', '12.34567', 'invalid'],
    ['rank', '2.5', 'invalid'],
    ['rank', '0', 'invalid'],
    ['rank', '2147483648', 'invalid'],
    ['tier', 'D', 'invalid'],
    ['notes', 'n'.repeat(4001), 'invalid'],
  ] as const)('finds %s of %j %s', (field, value, code) => {
    expect(fieldErrorCodes({ ...VALID, [field]: value })).toEqual({
      [field]: code,
    })
  })

  it('finds an end before the start a mistake of the end, beside other mistakes', () => {
    expect(
      fieldErrorCodes({
        ...VALID,
        name: '',
        end: parseZonedDateTime('2026-11-17T09:29[America/Chicago]'),
      }),
    ).toEqual({ name: 'required', end: 'beforeStart' })
  })

  it('sends the values as the API takes them, with times as instants', () => {
    expect(toRequest(VALID)).toEqual({
      canonicalId: 'widget-1',
      name: 'Widget',
      start: '2026-11-17T15:30:00.000Z',
      end: '2026-11-17T17:30:00.000Z',
      measure: '12.5',
      rank: 3,
      tier: 'B',
      notes: null,
    })
  })
})
