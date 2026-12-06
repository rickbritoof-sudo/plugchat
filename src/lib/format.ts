import { getMessages } from "@/lib/i18n"
import { fmt, intlLocale, type Locale } from "@/lib/i18n/locale"

const SECONDS_IN_MINUTE = 60
const SECONDS_IN_HOUR = 3_600
const SECONDS_IN_DAY = 86_400
const REPORT_AFTER_DAYS = 30
const MESSAGE_WINDOW_HOURS = 24
const DATE_OPTIONS: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }

const relativeFormats = new Map<Locale, Intl.RelativeTimeFormat>()

function relativeTime(locale: Locale): Intl.RelativeTimeFormat {
  const known = relativeFormats.get(locale)
  if (known) return known
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" })
  relativeFormats.set(locale, format)
  return format
}

/** "5 minutes ago", "yesterday", "3 days ago"; passados 30 dias, a data. */
export function timeAgo(d: Date | string | null | undefined, locale: Locale, now = new Date()): string {
  if (!d) return "-"
  const date = typeof d === "string" ? new Date(d) : d
  const seconds = Math.round((date.getTime() - now.getTime()) / 1000)
  const size = Math.abs(seconds)

  if (size < SECONDS_IN_MINUTE) return getMessages(locale).common.justNow
  if (size < SECONDS_IN_HOUR) return relativeTime(locale).format(Math.round(seconds / SECONDS_IN_MINUTE), "minute")
  if (size < SECONDS_IN_DAY) return relativeTime(locale).format(Math.round(seconds / SECONDS_IN_HOUR), "hour")
  if (size < REPORT_AFTER_DAYS * SECONDS_IN_DAY) return relativeTime(locale).format(Math.round(seconds / SECONDS_IN_DAY), "day")
  return date.toLocaleDateString(intlLocale(locale), DATE_OPTIONS)
}

/** Um número com o separador de milhar do idioma. */
export function num(n: number, locale: Locale) {
  return n.toLocaleString(intlLocale(locale))
}

export function daysLeft(d: Date, now = new Date()): number {
  return Math.ceil((d.getTime() - now.getTime()) / 86_400_000)
}

/**
 * Horas restantes na janela de 24 h de mensagens da Instagram, ou null se ela já fechou.
 * Fica aqui, e não em um componente "use client", porque páginas de servidor chamam.
 */
export function windowLeft(lastInboundAt: Date | null, now = new Date()): number | null {
  if (!lastInboundAt) return null
  const hoursPassed = (now.getTime() - lastInboundAt.getTime()) / 3_600_000
  const remaining = MESSAGE_WINDOW_HOURS - hoursPassed
  return remaining > 0 ? Math.floor(remaining) : null
}

/** "1 post", "4 posts", "any post", "the next post". */
export function scopeText(scope: string | null, mediaIds: string[] | null, locale: Locale) {
  const text = getMessages(locale).common
  if (scope === "specific") {
    const count = mediaIds?.length ?? 0
    return count === 1 ? text.scopeOnePost : fmt(text.scopePosts, { n: count })
  }
  return scope === "next" ? text.scopeNext : text.scopeAny
}
