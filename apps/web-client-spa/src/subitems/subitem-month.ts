import type { IntlShape } from 'react-intl'

/**
 * A month as the API writes it, such as `2027-03`, in the user's locale, such as
 * "March 2027".
 */
export function formatMonth(intl: IntlShape, month: string): string {
  const [year, monthOfYear] = month.split('-').map(Number)
  return intl.formatDate(firstDayOf(year ?? 1, monthOfYear ?? 1), {
    year: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
}

/** Each month of the year, from January, in the user's locale, with its number as its value. */
export function monthsOfTheYear(
  intl: IntlShape,
): { value: string; label: string }[] {
  return Array.from({ length: 12 }, (_, index) => ({
    value: String(index + 1),
    label: intl.formatDate(firstDayOf(2000, index + 1), {
      month: 'long',
      timeZone: 'UTC',
    }),
  }))
}

// In UTC, so that no time zone moves it into another month. Set apart from the
// constructor, which would read a year below 100 as the 1900s.
function firstDayOf(year: number, monthOfYear: number): Date {
  const date = new Date(0)
  date.setUTCFullYear(year, monthOfYear - 1, 1)
  return date
}
