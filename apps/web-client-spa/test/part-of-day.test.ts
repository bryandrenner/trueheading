import { describe, expect, it } from 'vitest'
import { partOfDay } from '../src/part-of-day.ts'

function at(hour: number, minute = 0): Date {
  return new Date(2026, 0, 15, hour, minute)
}

describe('partOfDay', () => {
  it.each([
    [at(5), 'morning'],
    [at(11, 59), 'morning'],
    [at(12), 'afternoon'],
    [at(17, 59), 'afternoon'],
    [at(18), 'evening'],
    [at(23, 59), 'evening'],
    [at(0), 'evening'],
    [at(4, 59), 'evening'],
  ])('puts %s in the %s', (time, expected) => {
    expect(partOfDay(time)).toBe(expected)
  })
})
