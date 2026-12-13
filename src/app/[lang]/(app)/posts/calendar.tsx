"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { toast } from "sonner"
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon, ClockIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { OpsSection } from "@/components/mc/ops"
import { fmt, plural } from "@/lib/i18n/locale"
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
    noCaption: string
    prev: string
    next: string
    today: string
    countOne: string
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
  const [day, setDay] = useState<string | null>(null)

  const { year, month: monthNumber } = monthParts(month)
  const firstWeekday = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay()
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  const cells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7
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

  const selectedDay = day && byDay.has(day) ? day : byDay.keys().next().value
  const date = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
  const scheduledLink = (id: string) => `/posts?a=${accountId}&v=panel&s=scheduled&d=${id}#post-${id}`
  const postLink = (post: CalendarPost) => (
    <div
      key={post.id}
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", post.id)
        event.dataTransfer.effectAllowed = "move"
        setDragId(post.id)
      }}
      onDragEnd={() => setDragId(null)}
      className={cn("mb-1 min-w-0 cursor-grab last:mb-0 active:cursor-grabbing", dragId === post.id && "opacity-40")}
    >
      <Link
        href={scheduledLink(post.id)}
        draggable={false}
        className="grid min-h-11 gap-0.5 rounded-md border border-transparent bg-brand-subtle/70 px-1.5 py-1.5 text-xs leading-snug text-on-brand-subtle hover:border-brand/40 hover:bg-brand-subtle"
      >
        <time dateTime={post.scheduledAt.toISOString()} className="font-semibold tabular-nums">{time.format(post.scheduledAt)}</time>
        <span className="line-clamp-2 wrap-anywhere text-foreground">{post.caption || post.hashtags || labels.noCaption}</span>
      </Link>
    </div>
  )

  return (
    <OpsSection
      id="calendario"
      title={title}
      action={
        <nav aria-label={labels.title} className="flex flex-wrap items-center gap-1 text-sm">
          <Link href={href(keyOf(prev))} aria-label={labels.prev} title={labels.prev} className="grid size-11 place-items-center rounded-full border bg-card hover:bg-muted">
            <ChevronLeftIcon className="size-4" aria-hidden />
          </Link>
          <Link href={href(todayKey.slice(0, 7))} className="inline-flex min-h-11 items-center rounded-full border bg-card px-4 font-medium hover:bg-muted">
            <span className="first-letter:uppercase">{labels.today}</span>
          </Link>
          <Link href={href(keyOf(next))} aria-label={labels.next} title={labels.next} className="grid size-11 place-items-center rounded-full border bg-card hover:bg-muted">
            <ChevronRightIcon className="size-4" aria-hidden />
          </Link>
        </nav>
      }
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="inline-flex min-w-0 items-center gap-2 wrap-anywhere">
          <CalendarDaysIcon className="size-4 shrink-0" aria-hidden />
          {labels.hint} · {timezone}
        </span>
        <span className="font-semibold text-foreground tabular-nums">{plural(posts.length, labels.countOne, labels.count)}</span>
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <table aria-label={labels.title} className="w-full table-fixed border-collapse text-center">
          <thead className="border-b bg-subtle/60 text-xs font-medium text-muted-foreground">
            <tr>
              {weekdays.map((day) => (
                <th key={day} scope="col" className="py-2.5 font-medium first-letter:uppercase">{day}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {Array.from({ length: cells / 7 }, (_, week) => (
              <tr key={week} className="divide-x divide-border">
                {Array.from({ length: 7 }, (_, col) => {
                  const day = week * 7 + col - firstWeekday + 1
                  const inMonth = day >= 1 && day <= daysInMonth
                  const key = inMonth ? `${month}-${String(day).padStart(2, "0")}` : ""
                  const dayPosts = byDay.get(key) ?? []
                  const isToday = key === todayKey
                  const isDropTarget = canDropOn(key)
                  const dateLabel = inMonth ? date.format(new Date(Date.UTC(year, monthNumber - 1, day))) : ""
                  const dayNumber = (
                    <span
                      aria-current={isToday ? "date" : undefined}
                      className={cn("inline-grid size-6 place-items-center rounded-full text-xs font-semibold tabular-nums", isToday && "bg-foreground text-background")}
                    >
                      {day}
                    </span>
                  )
                  return (
                    <td
                      key={col}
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
                        "p-0 align-top lg:p-1.5",
                        !inMonth && "bg-subtle/40",
                        isToday && "bg-brand-subtle/40",
                        isDropTarget && "outline-2 -outline-offset-2 outline-dashed outline-brand/60",
                        target?.day === key && "bg-brand-subtle outline-2 -outline-offset-2 outline-brand",
                      )}
                    >
                      {inMonth && (
                        <>
                          {dayPosts.length > 0 ? (
                            <button
                              type="button"
                              aria-controls="calendar-day-posts"
                              aria-pressed={selectedDay === key}
                              aria-label={`${dateLabel} · ${plural(dayPosts.length, labels.countOne, labels.count)}`}
                              onClick={() => setDay(key)}
                              className="flex min-h-14 w-full flex-col items-center gap-0.5 pt-1 text-link hover:bg-muted focus-visible:-outline-offset-2 aria-pressed:bg-brand-subtle aria-pressed:text-on-brand-subtle lg:hidden"
                            >
                              {dayNumber}
                              <span className="rounded-full bg-brand px-1.5 text-[11px] leading-4 font-semibold text-white tabular-nums">{dayPosts.length}</span>
                            </button>
                          ) : (
                            <div className="min-h-14 pt-1 text-muted-foreground lg:hidden">{dayNumber}</div>
                          )}
                          <div className={cn("hidden min-h-14 text-left lg:block", posts.length > 0 && "lg:min-h-24")}>
                            <div className="flex flex-wrap items-center gap-1 pb-1">
                              {dayNumber}
                              {isToday && <span className="text-xs font-medium text-muted-foreground">{labels.today}</span>}
                            </div>
                            {dayPosts.slice(0, 3).map(postLink)}
                            {dayPosts.length > 3 && (
                              <details className="mt-1">
                                <summary className="cursor-pointer rounded-md px-1 py-2 text-xs font-medium text-link hover:bg-muted">
                                  {fmt(labels.more, { n: dayPosts.length - 3 })}
                                </summary>
                                {dayPosts.slice(3).map(postLink)}
                              </details>
                            )}
                          </div>
                        </>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {selectedDay && (
          <div id="calendar-day-posts" className="border-t border-border lg:hidden">
            <h3 className="bg-subtle/50 px-3 py-2.5 text-sm font-semibold first-letter:uppercase" aria-live="polite">
              {date.format(new Date(`${selectedDay}T00:00:00Z`))}
            </h3>
            <ul className="divide-y divide-border">
              {byDay.get(selectedDay)?.map((post) => (
                <li key={post.id}>
                  <Link href={scheduledLink(post.id)} className="flex min-h-12 items-center gap-3 px-3 py-2 text-sm hover:bg-muted">
                    <time dateTime={post.scheduledAt.toISOString()} className="shrink-0 font-semibold text-link tabular-nums">{time.format(post.scheduledAt)}</time>
                    <span className="line-clamp-2 min-w-0 flex-1 wrap-anywhere">{post.caption || post.hashtags || labels.noCaption}</span>
                    <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {posts.length > 0 && <p className="hidden text-xs text-muted-foreground lg:block">{labels.dragHint}</p>}
      {posts.length === 0 && <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">{labels.empty}</p>}
      {confirmText && target && (
        <div
          role="status"
          aria-live="polite"
          className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 shadow-lg"
        >
          <ClockIcon className="size-4 text-muted-foreground" aria-hidden />
          <p className="min-w-0 flex-1 basis-52 text-sm">{confirmText}</p>
          <Button className="min-h-11" disabled={pending} loading={pending} onClick={move}>
            {labels.move}
          </Button>
          <Button className="min-h-11" variant="ghost" disabled={pending} onClick={() => setTarget(null)}>
            {labels.cancel}
          </Button>
        </div>
      )}
    </OpsSection>
  )
}
