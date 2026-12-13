import Link from "next/link"
import { useId, type ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { ArrowRightIcon, RadioIcon, UsersIcon } from "lucide-react"
import { Horizon } from "./horizon"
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
    <header className="pc-welcome">
      <Horizon />
      <div className="pc-welcome-body">
        <h1 className="text-[clamp(1.75rem,3vw,2.375rem)] leading-tight font-bold tracking-[-.04em] wrap-anywhere">{title}</h1>
        <div className="flex flex-wrap items-center gap-x-5 text-sm font-medium text-slate-600">
          <span className="inline-flex min-w-0 items-center gap-1.5"><RadioIcon className="size-4 shrink-0" aria-hidden />{channels}</span>
          <span className="inline-flex min-w-0 items-center gap-1.5"><UsersIcon className="size-4 shrink-0" aria-hidden />{contacts}</span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2.5">{primary}{secondary}</div>
      </div>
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
        "pc-action group flex min-w-0 items-center gap-3 rounded-lg px-2.5 py-2.5 hover:bg-background motion-safe:transition-colors",
        className,
      )}
    >
      <span className="pc-action-mark grid size-10 shrink-0 place-items-center rounded-lg">
        <Icon className="size-5" strokeWidth={1.8} aria-hidden />
      </span>
      <div className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-semibold">
          <span>{title}</span>
          {badge}
        </span>
        <span className="text-[0.8125rem] leading-snug text-muted-foreground wrap-anywhere">{text}</span>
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
    <div className="pc-stat grid min-w-0 grid-rows-[1fr_auto_auto] items-center gap-2.5 bg-card p-3.5 sm:p-5">
      <div className="flex items-center gap-2.5 max-sm:flex-col max-sm:items-start">
        <span className="pc-stat-icon grid size-8 shrink-0 place-items-center rounded-[10px]">
          <Icon className="size-[17px]" aria-hidden />
        </span>
        <span className="text-[0.8125rem] leading-snug font-medium text-muted-foreground wrap-anywhere">{label}</span>
      </div>
      <span className="font-heading text-[clamp(1.5rem,2.35vw,2rem)] leading-tight font-bold tracking-tight tabular-nums wrap-anywhere">{value}</span>
      <div className="h-1 overflow-hidden rounded-pill bg-subtle" aria-hidden>
        <div className="pc-stat-fill h-full rounded-pill" style={{ width: `${Math.max(0, Math.min(100, share))}%` }} />
      </div>
    </div>
  )
}

/** One point per calendar day, with a flat tangent at each point to avoid overshooting the data. */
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
  const id = useId()
  const format = new Intl.NumberFormat(intlLocale(locale), { notation: "compact", maximumFractionDigits: 1 })
  const weekday = new Intl.DateTimeFormat(intlLocale(locale), { weekday: "short", timeZone: "UTC" })
  const label = (day: string) => weekday.format(new Date(`${day}T12:00:00Z`))
  const total = bars.reduce((sum, bar) => sum + bar.n, 0)

  const number = new Intl.NumberFormat(intlLocale(locale))
  const fullDate = new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "short", timeZone: "UTC" })
  const peak = Math.max(1, ...bars.map(({ n }) => n))
  const points = bars.map((bar, i) => ({
    ...bar,
    x: (i + 0.5) * 100,
    y: 148 - (bar.n / peak) * 125,
    date: fullDate.format(new Date(`${bar.day}T12:00:00Z`)),
  }))
  const line = points.map(({ x, y }, i) =>
    i === 0 ? `M${x},${y}` : `C${x - 55},${points[i - 1].y} ${x - 45},${y} ${x},${y}`,
  ).join(" ")
  const width = Math.max(1, points.length) * 100

  return (
    <figure className="grid gap-2">
      {total === 0 ? (
        <div className="grid min-h-48 content-center justify-items-center gap-3 text-center">
          <svg viewBox="0 0 120 64" className="w-28 text-brand" fill="none" aria-hidden>
            <rect x="16" y="7" width="88" height="51" rx="9" fill="#edf3ff" stroke="#c7d7ff" />
            <path d="M27 19H93M27 32H93M27 45H93" stroke="#bdccf2" strokeDasharray="3 4" />
            <path d="M27 44H93" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
            <circle cx="93" cy="44" r="4" fill="white" stroke="currentColor" strokeWidth="2" />
          </svg>
          <p className="text-sm text-muted-foreground">{empty}</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <strong className="font-heading text-2xl font-bold tracking-tight tabular-nums">{number.format(total)}</strong>
            <span className="text-sm text-muted-foreground">{eventsLabel}</span>
          </div>
          <div className="pc-chart relative grid grid-cols-7">
            <svg aria-hidden viewBox={`0 0 ${width} 150`} preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 top-0 h-36 w-full overflow-visible">
              <defs>
                <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
                  <stop stopColor="var(--tk-brand)" stopOpacity=".24" />
                  <stop offset="1" stopColor="var(--tk-brand)" stopOpacity=".015" />
                </linearGradient>
              </defs>
              {[23, 65, 107, 148].map((y) => <path key={y} d={`M0 ${y}H${width}`} stroke="var(--tk-border)" strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />)}
              <path d={`${line} V148 H50 Z`} fill={`url(#${id})`} />
              <path className="pc-series" d={line} pathLength="1" stroke="var(--tk-brand)" strokeWidth="2.6" fill="none" vectorEffect="non-scaling-stroke" />
            </svg>
            {points.map(({ day, n, y, date, today }) => (
              <div key={day} className="pc-day group relative min-w-0 rounded-md text-center" tabIndex={0}
                role="img" aria-label={`${date} · ${number.format(n)} ${eventsLabel}`}>
                <div aria-hidden className="relative h-36">
                  <div className="absolute top-0 bottom-0 left-1/2 border-l border-dashed border-transparent group-hover:border-brand/40 group-focus:border-brand/40" />
                  <span style={{ top: `${100 * y / 150}%` }} className={cn(
                    "absolute left-1/2 size-2.5 -translate-1/2 rounded-full border-[2.5px] border-brand bg-white group-hover:scale-125 group-focus:scale-125 motion-safe:transition-transform",
                    today && "size-3 border-white bg-brand ring-[5px] ring-brand/15",
                  )} />
                  <span className="pc-reading" style={{ bottom: `${100 - 100 * y / 150}%` }}>{date} · {number.format(n)}</span>
                </div>
                <span className={cn("mt-3 block text-xs capitalize text-muted-foreground", today && "font-semibold text-link")}>{label(day)}</span>
                <span className="mt-1 block text-xs font-semibold tabular-nums">{format.format(n)}</span>
              </div>
            ))}
          </div>
        </>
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
