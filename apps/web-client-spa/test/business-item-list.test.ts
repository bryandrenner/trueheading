import { describe, expect, it } from 'vitest'
import {
  appliedFilters,
  type BusinessItemListSearch,
  type FilterKind,
  hasFilters,
  parseListSearch,
  primarySort,
  sortBy,
  toListQuery,
  withoutFilter,
} from '../src/business-items/business-item-list.ts'

describe('the list’s search params', () => {
  it('keep each that the list takes', () => {
    const search = {
      sort: '-start,name',
      tier: 'B',
      startFrom: '2026-01-31',
      startTo: '2026-02-28',
    }

    expect(parseListSearch(search)).toEqual(search)
  })

  it('leave out anything else, rather than failing the page', () => {
    expect(
      parseListSearch({
        sort: 'notes',
        tier: 'D',
        startFrom: 'yesterday',
        startTo: '2026-02-30',
        other: 1,
      }),
    ).toEqual({})
  })

  // Since the list has no drafts, which have a list of their own.
  it('leave out a draft filter, from a link made before', () => {
    expect(parseListSearch({ tier: 'B', draft: true })).toEqual({ tier: 'B' })
  })

  it.each(['', 'name,-name', 'name,', '+name', 'id'])(
    'leave out the sort %j',
    (sort) => {
      expect(parseListSearch({ sort })).toEqual({})
    },
  )

  it.each<[BusinessItemListSearch, boolean]>([
    [{}, false],
    [{ sort: 'name' }, false],
    [{ tier: 'A' }, true],
    [{ startFrom: '2026-01-01' }, true],
    [{ startTo: '2026-01-01' }, true],
  ])('of %j have filters: %j', (search, expected) => {
    expect(hasFilters(search)).toBe(expected)
  })
})

describe('the list’s applied filters', () => {
  const search: BusinessItemListSearch = {
    sort: '-name',
    startTo: '2026-02-28',
    tier: 'B',
    startFrom: '2026-01-31',
  }

  it('are each of the search’s filters, in the form’s order', () => {
    expect(appliedFilters(search)).toEqual([
      { kind: 'tier', tier: 'B' },
      { kind: 'startFrom', day: '2026-01-31' },
      { kind: 'startTo', day: '2026-02-28' },
    ])
  })

  it('are none, without filters', () => {
    expect(appliedFilters({ sort: '-name' })).toEqual([])
  })

  it.each<[FilterKind, BusinessItemListSearch]>([
    ['tier', { sort: '-name', startFrom: '2026-01-31', startTo: '2026-02-28' }],
    ['startFrom', { sort: '-name', tier: 'B', startTo: '2026-02-28' }],
    ['startTo', { sort: '-name', tier: 'B', startFrom: '2026-01-31' }],
  ])(
    'lose only the %s filter, keeping the sort and the others',
    (kind, expected) => {
      expect(withoutFilter(search, kind)).toEqual(expected)
    },
  )
})

describe('sorting the list by a column', () => {
  it('shows the first field as the sort, or the default', () => {
    expect(primarySort('-start,name')).toEqual({
      field: 'start',
      isDescending: true,
    })
    expect(primarySort(undefined)).toEqual({
      field: 'canonicalId',
      isDescending: false,
    })
  })

  it('keeps the sort before it, to break ties', () => {
    expect(sortBy(undefined, 'tier', false)).toBe('tier')
    expect(sortBy('tier', 'name', true)).toBe('-name,tier')
    expect(sortBy('-name,tier', 'start', false)).toBe('start,-name')
  })

  it('reverses a column that it’s sorted by already', () => {
    expect(sortBy('tier,-name', 'tier', true)).toBe('-tier,-name')
  })

  // Since it has no ties, and it's the default.
  it('keeps nothing else when sorted by the canonical ID', () => {
    expect(sortBy('tier,name', 'canonicalId', true)).toBe('-canonicalId')
    expect(sortBy('tier,name', 'canonicalId', false)).toBeUndefined()
  })
})

describe('what the list asks the API for', () => {
  it('is nothing, for no search params', () => {
    expect(toListQuery({}, 'America/Chicago')).toEqual({})
  })

  it('is each search param, with the dates’ whole days in the time zone', () => {
    expect(
      toListQuery(
        {
          sort: '-start',
          tier: 'A',
          startFrom: '2026-01-31',
          // The day the clocks go forward, which is 23 hours long.
          startTo: '2026-03-08',
        },
        'America/Chicago',
      ),
    ).toEqual({
      sort: '-start',
      tier: 'A',
      startFrom: '2026-01-31T06:00:00.000Z',
      startBefore: '2026-03-09T05:00:00.000Z',
    })
  })
})
