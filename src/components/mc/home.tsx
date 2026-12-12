import Link from "next/link"
import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { ArrowRightIcon, SparklesIcon } from "lucide-react"
import { Aurora } from "./aurora"
import { cn } from "@/lib/utils"
import { intlLocale, type Locale } from "@/lib/i18n/locale"
import type { WeekBar } from "@/lib/home-week"

/**
 * The home banner. It is the only place in the panel with a background that moves:
 * the aurora sits behind a hairline card, the type stays on the surface, and the
 * progress ring carries the one number the owner came to see.
 */
export function HomeHero({
  badge,
  title,
  intro,
  channels,
  contacts,
  primary,
  secondary,
  progress,
}: {
  badge: string
  title: ReactNode
  intro: string
  channels: ReactNode
  contacts: ReactNode
  primary?: ReactNode
  secondary?: ReactNode
  progress: { done: number; total: number; label: string; caption: string }
}) {
  const pct = progress.total > 0 ? progress.done / progress.total : 0
  const radius = 52
  const circumference = 2 * Math.PI * radius

  return (
    <section className="relative isolate overflow-hidden rounded-xl border border-border bg-card">
      <Aurora />
      <span aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-b from-card/55 via-card/30 to-card/65" />
      <div className="relative grid gap-6 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_15rem] lg:items-center lg:gap-10">
        <div className="grid min-w-0 gap-3.5">
          <span className="inline-flex w-fit items-center gap-1.5 rounded-pill border border-brand/20 bg-card/80 px-2.5 py-1 text-[0.6875rem] leading-none font-semibold tracking-wide text-on-brand-subtle uppercase backdrop-blur">
            <SparklesIcon className="size-3.5" aria-hidden />
            {badge}
          </span>
          <h1 className="text-display max-w-[26ch] leading-[1.08] wrap-anywhere">{title}</h1>
          <p className="max-w-[56ch] text-sm text-muted-foreground">{intro}</p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {primary}
            {secondary}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {channels}
            {contacts}
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-border bg-card/85 p-3 backdrop-blur-sm lg:grid lg:justify-items-center lg:gap-2 lg:p-4">
          <div className="relative grid size-24 shrink-0 place-items-center">
            <svg viewBox="0 0 120 120" className="size-24 -rotate-90" aria-hidden>
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                strokeWidth="10"
                className="stroke-subtle"
              />
              {pct > 0 && (
                <circle
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  strokeWidth="10"
                  strokeLinecap="round"
                  className="stroke-brand transition-[stroke-dasharray] duration-700 ease-out motion-reduce:transition-none"
                  strokeDasharray={`${pct * circumference} ${circumference}`}
                />
              )}
            </svg>
            <span className="absolute font-heading text-xl leading-none font-bold tabular-nums">
              {progress.done}
              <span className="text-sm font-semibold text-muted-foreground">/{progress.total}</span>
            </span>
          </div>
          <div className="grid min-w-0 gap-0.5 lg:text-center">
            <span className="text-xs font-semibold">{progress.label}</span>
            <span className="text-xs leading-snug text-muted-foreground">{progress.caption}</span>
          </div>
        </div>
      </div>
    </section>
  )
}

/** A shortcut with room to breathe: icon tile, one line of why, arrow that steps right. */
export function ActionTile({
  href,
  icon: Icon,
  title,
  text,
  badge,
  className,
}: {
  href: string
  icon: LucideIcon
  title: string
  text: string
  badge?: ReactNode
  className?: string
}) {
  return (
    <Link
      href={href}
      className={cn(
        "group relative flex min-h-32 flex-col justify-between gap-4 overflow-hidden rounded-xl border border-border bg-card p-4",
        "transition duration-200 ease-out hover:-translate-y-0.5 hover:border-brand/35 hover:shadow-card motion-reduce:transition-none motion-reduce:hover:translate-y-0",
        className,
      )}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-px h-px bg-gradient-to-r from-transparent via-brand/60 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100"
      />
      <div className="flex items-start justify-between gap-3">
        <span className="grid size-10 place-items-center rounded-lg bg-brand-subtle text-on-brand-subtle transition-colors duration-200 group-hover:bg-brand group-hover:text-on-brand">
          <Icon className="size-5" aria-hidden />
        </span>
        <ArrowRightIcon
          className="mt-1 size-4 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-foreground motion-reduce:transition-none"
          aria-hidden
        />
      </div>
      <div className="grid min-w-0 gap-0.5">
        <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <span className="truncate">{title}</span>
          {badge}
        </span>
        <span className="text-xs leading-snug text-muted-foreground">{text}</span>
      </div>
    </Link>
  )
}

/** One number, its label, and a bar that shows it against the biggest of the group. */
export function MetricTile({
  icon: Icon,
  label,
  value,
  share,
}: {
  icon: LucideIcon
  label: string
  value: string
  /** 0 to 100, already relative to the largest number on the row. */
  share: number
}) {
  return (
    <div className="grid min-w-0 gap-2 rounded-xl border border-border bg-card p-4 transition-colors duration-200 hover:border-brand/25">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 text-[0.6875rem] leading-4 font-medium tracking-wide text-muted-foreground uppercase line-clamp-2 sm:line-clamp-1">{label}</span>
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </div>
      <span className="font-heading text-[1.75rem] leading-none font-bold tabular-nums">{value}</span>
      <div className="h-1.5 overflow-hidden rounded-pill bg-subtle" aria-hidden>
        <div
          className="h-full rounded-pill bg-brand transition-[width] duration-700 ease-out motion-reduce:transition-none"
          style={{ width: `${Math.max(2, Math.min(100, share))}%` }}
        />
      </div>
    </div>
  )
}

/** Seven columns of one week, the last one accented. The table underneath is the real text. */
export function WeekChart({
  bars,
  locale,
  dayLabel,
  eventsLabel,
  empty,
  caption,
}: {
  bars: WeekBar[]
  locale: Locale
  dayLabel: string
  eventsLabel: string
  empty: string
  caption: string
}) {
  const weekday = new Intl.DateTimeFormat(intlLocale(locale), { weekday: "short" })
  const label = (day: string) => weekday.format(new Date(`${day}T12:00:00Z`))
  const total = bars.reduce((sum, bar) => sum + bar.n, 0)

  return (
    <figure className="grid gap-3">
      {total === 0 ? (
        <div className="grid min-h-24 place-items-center rounded-lg border border-dashed border-border px-4 py-6 text-center">
          <p className="text-xs text-muted-foreground">{empty}</p>
        </div>
      ) : (
        <div className="grid gap-1.5">
          <div className="flex items-end gap-1.5 border-b border-border sm:gap-2" aria-hidden>
            {bars.map((bar) => (
              <div key={bar.day} className="group flex min-w-0 flex-1 flex-col items-center gap-1.5">
                <span className="text-[0.625rem] leading-none tabular-nums text-muted-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                  {bar.n}
                </span>
                <div className="flex h-24 w-full items-end">
                  <div
                    className={cn(
                      "w-full rounded-t-md transition-[height,background-color] duration-500 ease-out motion-reduce:transition-none",
                      bar.today ? "bg-brand" : "bg-brand/25 group-hover:bg-brand/45",
                    )}
                    style={{ height: `${bar.height}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="flex gap-1.5 sm:gap-2" aria-hidden>
            {bars.map((bar) => (
              <span
                key={bar.day}
                className={cn(
                  "min-w-0 flex-1 truncate text-center text-[0.625rem] leading-none text-muted-foreground",
                  bar.today && "font-semibold text-foreground",
                )}
              >
                {label(bar.day)}
              </span>
            ))}
          </div>
        </div>
      )}
      <table className="sr-only">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th>{dayLabel}</th>
            <th>{eventsLabel}</th>
          </tr>
        </thead>
        <tbody>
          {bars.map((bar) => (
            <tr key={bar.day}>
              <td>{bar.day}</td>
              <td>{bar.n}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}
