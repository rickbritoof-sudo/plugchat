// Wall-clock helpers for the owner's time zone. The panel shows and accepts dates in
// the account's time zone (Settings), never in the server's. Scheduling turns what the
// owner typed into an absolute instant here, so the same hour means the same hour
// wherever the request runs.

export type ZoneParts = { year: number; month: number; day: number; hour: number; minute: number }

const pad = (n: number) => String(n).padStart(2, "0")

/** The date and time of `at` as seen on a clock in `timeZone`. */
export function zoneParts(at: Date, timeZone: string): ZoneParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(at)
  const num = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  return { year: num("year"), month: num("month"), day: num("day"), hour: num("hour"), minute: num("minute") }
}

/** YYYY-MM-DD in the given zone. */
export function zoneDayKey(at: Date, timeZone: string): string {
  const p = zoneParts(at, timeZone)
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`
}

/** The value a datetime-local input shows for this instant in the given zone. */
export function zoneInputValue(at: Date, timeZone: string): string {
  const p = zoneParts(at, timeZone)
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`
}

/**
 * "2026-12-10T15:00" (or with seconds) read as a wall clock in `timeZone`, turned into an
 * absolute instant. Null when the text is not a date and time. Seconds are dropped: the
 * panel only offers minutes.
 */
export function zonedToUtc(naive: string, timeZone: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::\d{2})?$/.exec(naive.trim())
  if (!m) return null
  const [, y, mo, d, h, mi] = m.map(Number)
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null
  const guess = Date.UTC(y, mo - 1, d, h, mi)
  // Intl gives us the offset at an instant; two passes settle the DST edge.
  let ts = guess
  for (let i = 0; i < 3; i++) {
    const p = zoneParts(new Date(ts), timeZone)
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute)
    if (asUtc === ts) break
    ts = guess - (asUtc - ts)
  }
  const out = new Date(ts)
  return Number.isNaN(out.getTime()) ? null : out
}

/** "GMT-3" for the zone at that instant, as a short hint next to the date field. */
export function zoneOffsetLabel(at: Date, timeZone: string, locale = "en-US"): string {
  const parts = new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: "shortOffset" }).formatToParts(at)
  return parts.find((part) => part.type === "timeZoneName")?.value ?? ""
}

/** The first instant of the month (YYYY-MM) in the given zone. */
export function monthStartUtc(month: string, timeZone: string): Date | null {
  if (!/^\d{4}-\d{2}$/.test(month)) return null
  return zonedToUtc(`${month}-01T00:00`, timeZone)
}

/** The month (YYYY-MM) that `at` falls in, in the given zone. */
export function zoneMonthKey(at: Date, timeZone: string): string {
  return zoneDayKey(at, timeZone).slice(0, 7)
}
