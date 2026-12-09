"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { toast } from "sonner"
import { CalendarDaysIcon, ClockIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { fmt } from "@/lib/i18n/locale"
import { zoneDayKey, zoneInputValue } from "@/lib/timezone"
import { cn } from "@/lib/utils"
import { moveScheduledPostAction } from "./actions"

export type CalendarPost = { id: string; type: string; caption: string; hashtags: string; scheduledAt: Date }

function monthParts(month: string) {
  const [y, m] = month.split("-").map(Number)
  return { year: y, month: m }
}

/**
 * A month grid of what is already scheduled, grouped by day in the account's zone. Dragging
 * a card to another day keeps its hour and asks before writing anything.
 */
export function PostCalendar({
  posts,
  month,
  timezone,
  locale,
  accountId,
  labels,
}: {
  posts: CalendarPost[]
  month: string
  timezone: string
  locale: string
  accountId: string
  labels: {
    title: string
    hint: string
    empty: string
    prev: string
    next: string
    today: string
    count: string
    more: string
    dragHint: string
    moveConfirm: string
    move: string
    moved: string
    cancel: string
  }
}) {
  const [pending, start] = useTransition()
  const [dragId, setDragId] = useState<string | null>(null)
  const [target, setTarget] = useState<{ post: CalendarPost; day: string } | null>(null)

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
  const href = (m: string) => `/posts?a=${accountId}&v=calendar&m=${m}`

  const movedMoment = (post: CalendarPost, day: string) => {
    const hhmm = zoneInputValue(post.scheduledAt, timezone).slice(11, 16)
    const wall = new Date(`${day}T${hhmm}:00Z`)
    return new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: "UTC" }).format(wall)
  }
  const confirmText = target ? fmt(labels.moveConfirm, { date: movedMoment(target.post, target.day) }) : ""
  const dragged = posts.find((p) => p.id === dragId) ?? null
  // a day only accepts the card when the same hour there is still ahead; past is not offered
  const canDropOn = (key: string) => {
    if (!dragged || !key) return false
    const hhmm = zoneInputValue(dragged.scheduledAt, timezone).slice(11, 16)
    return `${key}T${hhmm}` > zoneInputValue(new Date(), timezone)
  }

  const move = () => {
    if (!target || pending) return
    const { post, day } = target
    start(async () => {
      const result = await moveScheduledPostAction(accountId, post.id, day)
      const date = movedMoment(post, day)
      setTarget(null)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(fmt(labels.moved, { date }))
    })
  }

  return (
    <section className="grid gap-3" aria-labelledby="calendario">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="calendario" className="flex items-center gap-2 text-base font-semibold">
          <CalendarDaysIcon className="size-4 text-muted-foreground" aria-hidden />
          {title}
        </h2>
        <nav className="flex items-center gap-1 text-sm">
          <Link href={href(keyOf(prev))} className="inline-flex min-h-10 items-center rounded-full border px-3 hover:bg-muted">
            ← {labels.prev}
          </Link>
          <Link href={href(keyOf(next))} className="inline-flex min-h-10 items-center rounded-full border px-3 hover:bg-muted">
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
            const isDropTarget = canDropOn(key)
            return (
              <div
                key={i}
                role="gridcell"
                aria-label={inMonth ? `${day} · ${fmt(labels.count, { n: dayPosts.length })}` : undefined}
                onDragOver={(event) => {
                  if (isDropTarget) {
                    event.preventDefault()
                    event.dataTransfer.dropEffect = "move"
                  }
                }}
                onDrop={(event) => {
                  event.preventDefault()
                  const post = posts.find((x) => x.id === event.dataTransfer.getData("text/plain"))
                  if (post && canDropOn(key)) setTarget({ post, day: key })
                  setDragId(null)
                }}
                className={cn(
                  "min-h-24 min-w-0 border-r border-b p-1.5 last:border-r-0 [&:nth-child(7n)]:border-r-0",
                  !inMonth && "bg-muted/20",
                  isToday && "bg-primary/5",
                  isDropTarget && "outline-2 -outline-offset-2 outline-dashed outline-primary/30",
                  target?.day === key && "bg-primary/10 outline-2 -outline-offset-2 outline-primary/60",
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
                        <li
                            key={post.id}
                            draggable
                            onDragStart={(event) => {
                              event.dataTransfer.setData("text/plain", post.id)
                              event.dataTransfer.effectAllowed = "move"
                              setDragId(post.id)
                            }}
                            onDragEnd={() => setDragId(null)}
                            className={cn("min-w-0 cursor-grab active:cursor-grabbing", dragId === post.id && "opacity-40")}
                          >
                            <Link
                              href={`/posts?a=${accountId}&v=panel&s=scheduled#post-${post.id}`}
                              draggable={false}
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
      <p className="text-xs text-muted-foreground">{labels.dragHint}</p>
      {posts.length === 0 && <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">{labels.empty}</p>}
      {confirmText && target && (
        <div
          role="status"
          aria-live="polite"
          className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 shadow-lg"
        >
          <ClockIcon className="size-4 text-muted-foreground" aria-hidden />
          <p className="min-w-0 flex-1 text-sm">{confirmText}</p>
          <Button className="min-h-10" disabled={pending} loading={pending} onClick={move}>
            {labels.move}
          </Button>
          <Button className="min-h-10" variant="ghost" disabled={pending} onClick={() => setTarget(null)}>
            {labels.cancel}
          </Button>
        </div>
      )}
    </section>
  )
}
