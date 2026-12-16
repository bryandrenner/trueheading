import type { operations } from '@workspace/api-client/public'
import { parseDate } from '@internationalized/date'
import { z } from 'zod'
import { TIERS } from './business-item-form.ts'

/** The fields that the list can be sorted by, each by its column, as the API names it. */
export const SORT_FIELDS = [
  'canonicalId',
  'name',
  'start',
  'end',
  'measure',
  'rank',
  'tier',
  'createdAt',
  'updatedAt',
] as const

export type SortField = (typeof SORT_FIELDS)[number]

export interface Sort {
  field: SortField
  isDescending: boolean
}

/** What the API's list of BusinessItems takes. */
export type BusinessItemListQuery = NonNullable<
  operations['listBusinessItems']['parameters']['query']
>

const DEFAULT_SORT: Sort = { field: 'canonicalId', isDescending: false }

const day = z.string().refine(isDay)

// Anything else is left out, so that an edited URL shows a list, rather than an error.
export const listSearchSchema = z.object({
  /** Such as `-start,name`, as the API takes it. */
  sort: z
    .string()
    .refine((text) => parseSort(text) !== undefined)
    .optional()
    .catch(undefined),
  tier: z.enum(TIERS).optional().catch(undefined),
  /** The first day to start on, such as `2026-01-31`, in the browser's time zone. */
  startFrom: day.optional().catch(undefined),
  /** The last day to start on. */
  startTo: day.optional().catch(undefined),
})

/** The list's sort and filters, as the URL's search params keep them. */
export type BusinessItemListSearch = z.infer<typeof listSearchSchema>

export function parseListSearch(
  search: Record<string, unknown>,
): BusinessItemListSearch {
  return listSearchSchema.parse(search)
}

/** A filter that the list's search applies, with its value. */
export type AppliedFilter =
  | { kind: 'tier'; tier: NonNullable<BusinessItemListSearch['tier']> }
  /** A day, such as `2026-01-31`, as the search keeps it. */
  | { kind: 'startFrom'; day: string }
  | { kind: 'startTo'; day: string }

export type FilterKind = AppliedFilter['kind']

/** The search's filters, in the order that the form shows them. */
export function appliedFilters({
  tier,
  startFrom,
  startTo,
}: BusinessItemListSearch): AppliedFilter[] {
  const filters: AppliedFilter[] = []
  if (tier !== undefined) {
    filters.push({ kind: 'tier', tier })
  }
  if (startFrom !== undefined) {
    filters.push({ kind: 'startFrom', day: startFrom })
  }
  if (startTo !== undefined) {
    filters.push({ kind: 'startTo', day: startTo })
  }
  return filters
}

export function hasFilters(search: BusinessItemListSearch): boolean {
  return appliedFilters(search).length > 0
}

/** The search without one of its filters, keeping its sort and its other filters. */
export function withoutFilter(
  search: BusinessItemListSearch,
  kind: FilterKind,
): BusinessItemListSearch {
  return parseListSearch({ ...search, [kind]: undefined })
}

/** The field that the list is sorted by first. */
export function primarySort(sort: string | undefined): Sort {
  return (sort === undefined ? undefined : parseSort(sort))?.[0] ?? DEFAULT_SORT
}

/**
 * The search param that sorts the list by a column. What it was sorted by before breaks
 * ties, as sorting a spreadsheet by one column, then another, does, unless it's sorted by
 * the canonical ID, which has no ties.
 */
export function sortBy(
  current: string | undefined,
  field: SortField,
  isDescending: boolean,
): string | undefined {
  if (field === DEFAULT_SORT.field) {
    return isDescending ? formatSort([{ field, isDescending }]) : undefined
  }

  const before = (current === undefined ? undefined : parseSort(current)) ?? []
  const tieBreaker = before.find((sort) => sort.field !== field)
  return formatSort([
    { field, isDescending },
    ...(tieBreaker === undefined ? [] : [tieBreaker]),
  ])
}

/**
 * What the list asks the API for, which leaves drafts out, since they have a list of their
 * own. Its range of starts takes its first moment, and
 * leaves out its last, while the search's takes both days whole, in the time zone.
 */
export function toListQuery(
  { sort, tier, startFrom, startTo }: BusinessItemListSearch,
  timeZone: string,
): BusinessItemListQuery {
  return {
    ...(sort === undefined ? {} : { sort }),
    ...(tier === undefined ? {} : { tier }),
    ...(startFrom === undefined
      ? {}
      : { startFrom: parseDate(startFrom).toDate(timeZone).toISOString() }),
    ...(startTo === undefined
      ? {}
      : {
          startBefore: parseDate(startTo)
            .add({ days: 1 })
            .toDate(timeZone)
            .toISOString(),
        }),
  }
}

// Nothing, unless each is a field, and is there once.
function parseSort(text: string): Sort[] | undefined {
  const sorts: Sort[] = []
  for (const part of text.split(',')) {
    const isDescending = part.startsWith('-')
    const name = isDescending ? part.slice(1) : part
    const field = SORT_FIELDS.find((known) => known === name)
    if (field === undefined || sorts.some((sort) => sort.field === field)) {
      return undefined
    }
    sorts.push({ field, isDescending })
  }
  return sorts
}

function formatSort(sorts: Sort[]): string {
  return sorts
    .map(({ field, isDescending }) => (isDescending ? `-${field}` : field))
    .join(',')
}

function isDay(text: string): boolean {
  try {
    parseDate(text)
    return true
  } catch {
    return false
  }
}
