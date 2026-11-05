export type PartOfDay = 'morning' | 'afternoon' | 'evening'

/** The part of the day that a time falls in, in the browser's time zone. */
export function partOfDay(time: Date): PartOfDay {
  const hour = time.getHours()
  if (hour >= 5 && hour < 12) {
    return 'morning'
  }
  return hour >= 12 && hour < 18 ? 'afternoon' : 'evening'
}
