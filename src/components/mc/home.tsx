import Link from "next/link"
import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { ArrowRightIcon, RadioIcon, UsersIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { intlLocale, type Locale } from "@/lib/i18n/locale"
import type { WeekBar } from "@/lib/home-week"

export function HomeHero({
  title, channels, contacts, primary, secondary,
}: {
  title: ReactNode
  channels: ReactNode
  contacts: ReactNode
  primary: ReactNode
  secondary: ReactNode
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <div className="min-w-0">
        <h1 className="text-[clamp(2rem,3.5vw,2.75rem)] leading-tight font-bold tracking-tight wrap-anywhere">{title}</h1>
        <div className="flex flex-wrap items-center gap-x-5 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><RadioIcon className="size-4" aria-hidden />{channels}</span>
          <span className="inline-flex items-center gap-1.5"><UsersIcon className="size-4" aria-hidden />{contacts}</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">{primary}{secondary}</div>
    </header>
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
        "group flex min-w-0 items-center gap-3 rounded-lg px-3 py-3 hover:bg-brand-subtle/50 motion-safe:transition-colors",
        className,
      )}
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-md bg-brand-subtle text-on-brand-subtle group-hover:bg-brand group-hover:text-white motion-safe:transition-colors">
        <Icon className="size-4.5" aria-hidden />
      </span>
      <div className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-semibold">
          <span>{title}</span>
          {badge}
        </span>
        <span className="text-xs leading-snug text-muted-foreground">{text}</span>
      </div>
      <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground group-hover:text-link motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden />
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
    <div className="grid min-w-0 grid-rows-[1fr_auto_auto] gap-2.5 bg-card p-3.5 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 text-[0.8125rem] leading-snug font-medium text-muted-foreground wrap-anywhere">{label}</span>
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </div>
      <span className="font-heading text-[1.75rem] leading-none font-bold tabular-nums">{value}</span>
      <div className="h-1 overflow-hidden rounded-pill bg-subtle" aria-hidden>
        <div
          className="h-full rounded-pill bg-brand transition-[width] duration-700 ease-out motion-reduce:transition-none"
          style={{ width: `${Math.max(0, Math.min(100, share))}%` }}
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
  const format = new Intl.NumberFormat(intlLocale(locale), { notation: "compact", maximumFractionDigits: 1 })
  const weekday = new Intl.DateTimeFormat(intlLocale(locale), { weekday: "short", timeZone: "UTC" })
  const label = (day: string) => weekday.format(new Date(`${day}T12:00:00Z`))
  const total = bars.reduce((sum, bar) => sum + bar.n, 0)

  return (
    <figure className="grid gap-3">
      {total === 0 ? (
        <div className="grid min-h-40 place-items-center rounded-lg border border-dashed border-border px-4 py-6 text-center">
          <p className="text-xs text-muted-foreground">{empty}</p>
        </div>
      ) : (
        <div className="grid gap-1.5">
          <div className="flex items-end gap-1.5 border-b border-border sm:gap-2" aria-hidden>
            {bars.map((bar) => (
              <div key={bar.day} className="group flex min-w-0 flex-1 flex-col items-center gap-1.5">
                <span className="max-w-full text-[0.6875rem] leading-none font-medium tabular-nums text-muted-foreground">
                  {format.format(bar.n)}
                </span>
                <div className="flex h-32 w-full max-w-10 items-end" title={String(bar.n)}>
                  <div
                    className={cn(
                      "w-full rounded-t-md transition-[height,background-color] duration-500 ease-out motion-reduce:transition-none",
                      bar.today ? "bg-brand" : "bg-brand/25 group-hover:bg-brand/45",
                    )}
                    style={{ height: bar.n ? `${bar.height}%` : 0 }}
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
                  "min-w-0 flex-1 truncate text-center text-xs leading-none text-muted-foreground",
                  bar.today && "font-semibold text-foreground",
                )}
              >
                {label(bar.day)}
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="sr-only">
        <table>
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
      </div>
    </figure>
  )
}
