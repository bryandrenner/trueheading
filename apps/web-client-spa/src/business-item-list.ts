import type { operations } from '@bryandrenner/api-client/public'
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
  'draft',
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
  draft: z.boolean().optional().catch(undefined),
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

export function hasFilters({
  tier,
  draft,
  startFrom,
  startTo,
}: BusinessItemListSearch): boolean {
  return [tier, draft, startFrom, startTo].some((value) => value !== undefined)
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
 * What the list asks the API for, whose range of starts takes its first moment, and
 * leaves out its last, while the search's takes both days whole, in the time zone.
 */
export function toListQuery(
  { sort, tier, draft, startFrom, startTo }: BusinessItemListSearch,
  timeZone: string,
): BusinessItemListQuery {
  return {
    ...(sort === undefined ? {} : { sort }),
    ...(tier === undefined ? {} : { tier }),
    ...(draft === undefined ? {} : { draft }),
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
