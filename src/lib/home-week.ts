export type DayRow = {
  /** Calendar day as YYYY-MM-DD, in the database timezone. */
  day: string
  n: number
}

export type WeekBar = DayRow & {
  /** Bar height in percent: the busiest day is 100, a day with nothing is the baseline. */
  height: number
  /** The series ends today, so the last bar gets the accent. */
  today: boolean
}

/**
 * Turns seven day counters into bars. Heights are relative to the busiest day, and
 * every bar keeps a visible floor so a quiet day reads as "nothing happened", not as
 * "the chart is broken". Only the numbers already coming from the query are used.
 */
export function weekBars(days: DayRow[]): WeekBar[] {
  const max = Math.max(0, ...days.map((d) => d.n))
  return days.map((d, i) => ({
    day: d.day,
    n: d.n,
    height: max > 0 ? Math.max(6, Math.round((d.n / max) * 100)) : 6,
    today: i === days.length - 1,
  }))
}

/** The busiest day in the series, or null when the week is empty. */
export function weekPeak(days: DayRow[]): DayRow | null {
  if (!days.length || days.every((d) => d.n === 0)) return null
  return days.reduce((best, d) => (d.n > best.n ? d : best), days[0])
}
