import { parseZonedDateTime } from '@internationalized/date'
import { describe, expect, it } from 'vitest'
import type { BusinessItem } from '../src/business-items/business-item.ts'
import {
  type BusinessItemValues,
  EMPTY_VALUES,
  editedFields,
  fieldErrorCodes,
  hasEdits,
  toRequest,
  toUpdateRequest,
  toValues,
} from '../src/business-items/business-item-form.ts'

const VALID: BusinessItemValues = {
  draft: false,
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

  it.each(['new', 'trash', 'TRASH'])(
    'finds nothing wrong with the canonical ID %j, which no page has',
    (canonicalId) => {
      expect(fieldErrorCodes({ ...VALID, canonicalId })).toEqual({})
    },
  )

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
      draft: false,
    })
  })
})

describe('a draft', () => {
  const DRAFT: BusinessItemValues = { ...EMPTY_VALUES, draft: true }

  it('requires nothing, not even its canonical ID', () => {
    expect(fieldErrorCodes(DRAFT)).toEqual({})
    expect(fieldErrorCodes({ ...DRAFT, canonicalId: '  ' })).toEqual({})
  })

  it('is still checked for what it has', () => {
    expect(
      fieldErrorCodes({
        ...DRAFT,
        canonicalId: '-new',
        name: 'Two\nlines',
        start: VALID.start,
        end: parseZonedDateTime('2026-11-17T09:29[America/Chicago]'),
        measure: '1e3',
        rank: '2.5',
        tier: 'D',
      }),
    ).toEqual({
      canonicalId: 'invalid',
      name: 'invalid',
      end: 'beforeStart',
      measure: 'invalid',
      rank: 'invalid',
      tier: 'invalid',
    })
  })

  it('sends what it leaves out as null, its canonical ID too', () => {
    expect(toRequest({ ...DRAFT, canonicalId: '  ' })).toEqual({
      canonicalId: null,
      name: null,
      start: null,
      end: null,
      measure: null,
      rank: null,
      tier: null,
      notes: null,
      draft: true,
    })
  })
})

describe('editing a BusinessItem', () => {
  const item: BusinessItem = {
    id: '0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e30',
    canonicalId: 'widget-1',
    draft: false,
    name: 'Widget',
    // To the microsecond, as the API keeps a time, and a browser doesn't.
    start: '2026-11-17T15:30:45.123456+00:00',
    end: '2026-11-17T17:30:00+00:00',
    measure: '12.5',
    rank: 3,
    tier: 'B',
    notes: 'Fragile.',
    version: 3,
    createdAt: '2026-11-17T12:00:00+00:00',
    createdBy: '0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e40',
    createdDevice: null,
    updatedAt: '2026-11-17T12:00:00+00:00',
    updatedBy: '0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e40',
    updatedDevice: null,
    deletedAt: null,
  }

  const draft: BusinessItem = {
    ...item,
    draft: true,
    name: null,
    start: null,
    end: null,
    measure: null,
    rank: null,
    tier: null,
    notes: null,
  }

  it('starts with what the item has, in the time zone', () => {
    const values = toValues(item, 'America/Chicago')

    expect(values).toMatchObject({
      draft: false,
      canonicalId: 'widget-1',
      name: 'Widget',
      measure: '12.5',
      rank: '3',
      tier: 'B',
      notes: 'Fragile.',
    })
    expect(values.end?.toString()).toBe(
      '2026-11-17T11:30:00-06:00[America/Chicago]',
    )
    expect(fieldErrorCodes(values)).toEqual({})
  })

  it('starts with each field that a draft leaves out empty', () => {
    expect(toValues(draft, 'America/Chicago')).toEqual({
      ...EMPTY_VALUES,
      draft: true,
      canonicalId: 'widget-1',
    })
  })

  it('sends what it was, unchanged, when nothing is edited', () => {
    expect(toUpdateRequest(toValues(item, 'America/Chicago'), item)).toEqual({
      draft: false,
      name: 'Widget',
      start: item.start,
      end: item.end,
      measure: '12.5',
      rank: 3,
      tier: 'B',
      notes: 'Fragile.',
    })
  })

  it('sends a draft’s canonical ID, edited or cleared', () => {
    const values = toValues(draft, 'America/Chicago')

    expect(toUpdateRequest(values, draft).canonicalId).toBe('widget-1')
    expect(
      toUpdateRequest({ ...values, canonicalId: ' widget-2 ' }, draft)
        .canonicalId,
    ).toBe('widget-2')
    expect(
      toUpdateRequest({ ...values, canonicalId: '' }, draft),
    ).toHaveProperty('canonicalId', null)
  })

  it('finds a draft’s canonical ID that’s edited', () => {
    expect(
      editedFields(
        { ...toValues(draft, 'America/Chicago'), canonicalId: 'widget-2' },
        draft,
        'America/Chicago',
      ),
    ).toEqual(['canonicalId'])
  })

  it('sends a time that’s edited', () => {
    const values = toValues(item, 'America/Chicago')

    expect(
      toUpdateRequest(
        { ...values, end: values.end?.add({ hours: 1 }) ?? null },
        item,
      ).end,
    ).toBe('2026-11-17T18:30:00.000Z')
  })

  it('finds no edits in what the item has', () => {
    expect(
      editedFields(toValues(item, 'America/Chicago'), item, 'America/Chicago'),
    ).toEqual([])
  })

  it('finds each field that differs, in the form’s order, ignoring spaces around text', () => {
    const values = toValues(item, 'America/Chicago')

    expect(
      editedFields(
        {
          ...values,
          notes: '',
          name: ' Widget ',
          rank: '4',
          end: values.end?.add({ minutes: 1 }) ?? null,
          draft: true,
        },
        item,
        'America/Chicago',
      ),
    ).toEqual(['draft', 'end', 'rank', 'notes'])
  })

  it('finds a time that’s set or cleared', () => {
    const values = toValues(item, 'America/Chicago')

    expect(
      editedFields({ ...values, start: null }, item, 'America/Chicago'),
    ).toEqual(['start'])
    expect(
      editedFields(
        { ...toValues(draft, 'America/Chicago'), end: values.end },
        draft,
        'America/Chicago',
      ),
    ).toEqual(['end'])
  })
})

describe('whether a form has edits', () => {
  it('has none as it started, even with the same time in a new object', () => {
    expect(
      hasEdits(
        {
          ...VALID,
          start: parseZonedDateTime('2026-11-17T09:30[America/Chicago]'),
        },
        VALID,
      ),
    ).toBe(false)
  })

  it('has none for spaces around text, which saving trims', () => {
    expect(hasEdits({ ...EMPTY_VALUES, name: '  ' }, EMPTY_VALUES)).toBe(false)
    expect(hasEdits({ ...VALID, name: 'Widget' }, VALID)).toBe(false)
  })

  it('has some for any field changed, the canonical ID and the draft flag too', () => {
    for (const changed of [
      { canonicalId: 'widget-2' },
      { draft: true },
      { name: 'Gadget' },
      { start: null },
      { end: VALID.start },
      { measure: '12.6' },
      { rank: '4' },
      { tier: 'C' },
      { notes: 'Fragile.' },
    ] satisfies Partial<BusinessItemValues>[]) {
      expect(hasEdits({ ...VALID, ...changed }, VALID)).toBe(true)
    }
  })
})
