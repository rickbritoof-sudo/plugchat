import Link from "next/link"
import { CalendarDaysIcon, ClockIcon } from "lucide-react"
import { fmt } from "@/lib/i18n/locale"
import { zoneDayKey } from "@/lib/timezone"
import { cn } from "@/lib/utils"

export type CalendarPost = { id: string; type: string; caption: string; hashtags: string; scheduledAt: Date }

function monthParts(month: string) {
  const [y, m] = month.split("-").map(Number)
  return { year: y, month: m }
}

/** A month grid of what is already scheduled, grouped by day in the account's zone. */
export function PostCalendar({
  posts,
  month,
  timezone,
  locale,
  accountId,
  link,
  labels,
}: {
  posts: CalendarPost[]
  month: string
  timezone: string
  locale: string
  accountId: string
  link: (month: string) => string
  labels: {
    title: string
    hint: string
    empty: string
    prev: string
    next: string
    today: string
    count: string
    more: string
  }
}) {
  const { year, month: monthNumber } = monthParts(month)
  const firstWeekday = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay()
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  const cells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7
  // only the first letter: "dezembro de 2026" reads "Dezembro de 2026" (CSS::first-letter
  // is skipped because the calendar icon comes first)
  const rawTitle = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, monthNumber - 1, 1)))
  const title = rawTitle.charAt(0).toUpperCase() + rawTitle.slice(1)
  const weekdays = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 7 + i))))
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone: timezone })
  const todayKey = zoneDayKey(new Date(), timezone)
  const byDay = new Map<string, CalendarPost[]>()
  for (const post of posts) {
    const key = zoneDayKey(post.scheduledAt, timezone)
    byDay.set(key, [...(byDay.get(key) ?? []), post])
  }
  const prev = new Date(Date.UTC(year, monthNumber - 2, 1))
  const next = new Date(Date.UTC(year, monthNumber, 1))
  const keyOf = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`

  return (
    <section className="grid gap-3" aria-labelledby="calendario">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="calendario" className="flex items-center gap-2 text-base font-semibold">
          <CalendarDaysIcon className="size-4 text-muted-foreground" aria-hidden />
          {title}
        </h2>
        <nav className="flex items-center gap-1 text-sm">
          <Link href={link(keyOf(prev))} className="inline-flex min-h-10 items-center rounded-full border px-3 hover:bg-muted">
            ← {labels.prev}
          </Link>
          <Link href={link(keyOf(next))} className="inline-flex min-h-10 items-center rounded-full border px-3 hover:bg-muted">
            {labels.next} →
          </Link>
        </nav>
      </div>
      <p className="text-sm text-muted-foreground">
        {labels.hint} · {fmt(labels.count, { n: posts.length })}
      </p>
      <div role="grid" aria-label={labels.title} className="overflow-hidden rounded-xl border bg-card">
        <div role="row" className="grid grid-cols-7 border-b bg-muted/40 text-center text-xs font-medium text-muted-foreground">
          {weekdays.map((day) => (
            <span key={day} role="columnheader" className="py-2 first-letter:uppercase">
              {day}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {Array.from({ length: cells }, (_, i) => {
            const day = i - firstWeekday + 1
            const inMonth = day >= 1 && day <= daysInMonth
            const key = inMonth ? `${year}-${String(monthNumber).padStart(2, "0")}-${String(day).padStart(2, "0")}` : ""
            const dayPosts = key ? (byDay.get(key) ?? []) : []
            const isToday = key === todayKey
            return (
              <div
                key={i}
                role="gridcell"
                aria-label={inMonth ? `${day} · ${fmt(labels.count, { n: dayPosts.length })}` : undefined}
                className={cn(
                  "min-h-24 min-w-0 border-r border-b p-1.5 last:border-r-0 [&:nth-child(7n)]:border-r-0",
                  !inMonth && "bg-muted/20",
                  isToday && "bg-primary/5",
                )}
              >
                {inMonth && (
                  <>
                    <p className={cn("mb-1 flex items-center gap-1 text-xs font-medium text-muted-foreground", isToday && "text-primary")}>
                      {day}
                      {isToday && <span className="rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">{labels.today}</span>}
                    </p>
                    <ul className="grid gap-1">
                      {dayPosts.slice(0, 3).map((post) => (
                        <li key={post.id}>
                          <Link
                            href={`/posts?a=${accountId}&v=panel&s=scheduled#post-${post.id}`}
                            className="grid gap-0.5 rounded-md border border-border/70 bg-background px-1.5 py-1 text-[11px] leading-tight hover:border-primary/60 hover:bg-muted"
                          >
                            <span className="flex items-center gap-1 font-semibold tabular-nums">
                              <ClockIcon className="size-3" aria-hidden />
                              {time.format(post.scheduledAt)}
                            </span>
                            <span className="line-clamp-2 text-muted-foreground">{post.caption || post.hashtags || labels.empty}</span>
                          </Link>
                        </li>
                      ))}
                      {dayPosts.length > 3 && (
                        <li>
                          <Link href={`/posts?a=${accountId}&v=panel&s=scheduled`} className="text-[11px] font-medium underline">
                            {fmt(labels.more, { n: dayPosts.length - 3 })}
                          </Link>
                        </li>
                      )}
                    </ul>
                  </>
                )}
              </div>
            )
          })}
        </div>
      </div>
      {posts.length === 0 && <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">{labels.empty}</p>}
    </section>
  )
}
