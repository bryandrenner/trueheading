import { describe, expect, it } from 'vitest'
import {
  type ColumnDefault,
  type ColumnSize,
  DEFAULT_COLUMN_PREFERENCES,
  hasColumnPreferences,
  parseColumnPreferences,
  visibleColumnIds,
  withColumnWidths,
  withVisibleColumns,
} from '../src/lib/table-column-preferences.ts'

const COLUMNS: ColumnDefault[] = [
  { id: 'canonicalId', isHideable: false },
  { id: 'name' },
  { id: 'rank' },
  { id: 'createdAt', isHiddenByDefault: true },
  { id: 'updatedAt', isHiddenByDefault: true },
]

describe('a table’s columns', () => {
  it('show as their defaults say, until the user changes them', () => {
    expect([...visibleColumnIds(COLUMNS, DEFAULT_COLUMN_PREFERENCES)]).toEqual([
      'canonicalId',
      'name',
      'rank',
    ])
    expect(hasColumnPreferences(DEFAULT_COLUMN_PREFERENCES)).toBe(false)
  })

  it('keep only how the user’s choice differs from the defaults, in the columns’ order', () => {
    const preferences = withVisibleColumns(
      COLUMNS,
      DEFAULT_COLUMN_PREFERENCES,
      ['updatedAt', 'canonicalId', 'name'],
    )

    expect(preferences).toEqual({
      shown: ['updatedAt'],
      hidden: ['rank'],
      widths: {},
    })
    expect([...visibleColumnIds(COLUMNS, preferences)]).toEqual([
      'canonicalId',
      'name',
      'updatedAt',
    ])
    expect(hasColumnPreferences(preferences)).toBe(true)
  })

  it('keep showing one that can’t be hidden', () => {
    const preferences = withVisibleColumns(
      COLUMNS,
      DEFAULT_COLUMN_PREFERENCES,
      ['name'],
    )

    expect(visibleColumnIds(COLUMNS, preferences)).toContain('canonicalId')
  })

  it('have no preferences again once the user chooses the defaults', () => {
    const changed = withVisibleColumns(COLUMNS, DEFAULT_COLUMN_PREFERENCES, [
      'canonicalId',
    ])

    const back = withVisibleColumns(COLUMNS, changed, [
      'canonicalId',
      'name',
      'rank',
    ])

    expect(hasColumnPreferences(back)).toBe(false)
  })

  it('keep each width in pixels, and forget one that’s a fraction again', () => {
    const resized = withColumnWidths(
      DEFAULT_COLUMN_PREFERENCES,
      new Map<string, ColumnSize>([
        ['name', 180.4],
        ['rank', '1fr'],
      ]),
    )
    expect(resized.widths).toEqual({ name: 180 })
    expect(hasColumnPreferences(resized)).toBe(true)

    const again = withColumnWidths(
      resized,
      new Map<string, ColumnSize>([['name', '1fr']]),
    )

    expect(again.widths).toEqual({})
  })

  it('keep a hidden column’s width, for when it’s shown again', () => {
    const resized = withColumnWidths(
      withVisibleColumns(COLUMNS, DEFAULT_COLUMN_PREFERENCES, ['canonicalId']),
      new Map([['canonicalId', 200]]),
    )
    const withRank = { ...resized, widths: { ...resized.widths, rank: 90 } }

    expect(
      withColumnWidths(withRank, new Map([['canonicalId', 210]])).widths,
    ).toEqual({ canonicalId: 210, rank: 90 })
  })
})

describe('stored column preferences', () => {
  it('are read as they were kept', () => {
    const kept = {
      shown: ['createdAt'],
      hidden: ['rank'],
      widths: { name: 180 },
    }

    expect(parseColumnPreferences(kept, COLUMNS)).toEqual(kept)
  })

  it('leave out what’s no longer a column, or can’t be hidden', () => {
    expect(
      parseColumnPreferences(
        {
          shown: ['gone', 'createdAt'],
          hidden: ['canonicalId', 'rank', 3],
          widths: { gone: 100, name: 180 },
        },
        COLUMNS,
      ),
    ).toEqual({
      shown: ['createdAt'],
      hidden: ['rank'],
      widths: { name: 180 },
    })
  })

  it.each([
    ['not an object', 'columns'],
    ['an array', []],
    ['null', null],
  ])('are the defaults when they’re %s', (_, value) => {
    expect(parseColumnPreferences(value, COLUMNS)).toEqual(
      DEFAULT_COLUMN_PREFERENCES,
    )
  })

  it.each([
    ['a negative width', -5],
    ['no width', 0],
    ['a width that isn’t a number', '180'],
    ['an infinite width', Number.POSITIVE_INFINITY],
  ])('leave out %s', (_, width) => {
    expect(
      parseColumnPreferences({ widths: { name: width } }, COLUMNS).widths,
    ).toEqual({})
  })
})
