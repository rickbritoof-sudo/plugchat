"use client"

import { useState, useTransition } from "react"
import { ChevronDownIcon, CalendarClockIcon, SlidersHorizontalIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { OpsPill } from "@/components/mc/ops"
import { useT } from "@/components/i18n"
import { fmt } from "@/lib/i18n/locale"
import { zoneInputValue } from "@/lib/timezone"
import { approvePostAction, cancelScheduleAction, deletePostAction, publishPostAction, reschedulePostAction, schedulePostAction, setSwitchAction, type Result } from "./actions"

const MODULES = ["automation", "posts", "ads", "publishing", "like_comments"] as const

export function Switches({ accountId, state, isPage }: { accountId: string; state: Record<(typeof MODULES)[number], boolean>; isPage?: boolean }) {
  const { t } = useT()
  const [pending, start] = useTransition()
  return (
    <details className="workspace-surface group/switches">
      <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-3 py-2.5 hover:bg-subtle/40 sm:px-4 [&::-webkit-details-marker]:hidden">
        <span className="inline-flex flex-1 items-center gap-2 text-sm font-semibold">
          <SlidersHorizontalIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          {t.posts.switchesTitle}
        </span>
        <span className="order-last flex w-full flex-wrap items-center gap-1.5 sm:order-none sm:w-auto">
          {(["posts", "publishing"] as const).map((key) => (
            <OpsPill key={key} tone={state[key] ? "green" : "amber"} className="whitespace-normal">
              {t.posts[`switch_${key}`]} · {state[key] ? t.posts.on : t.posts.off}
            </OpsPill>
          ))}
        </span>
        <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground group-open/switches:rotate-180 motion-safe:transition-transform" aria-hidden />
      </summary>
      <p className="border-t border-border px-3 pt-3 text-xs leading-relaxed text-muted-foreground sm:px-4">{t.posts.switchesHint}</p>
      <ul className="grid gap-2 p-3 sm:grid-cols-2 sm:px-4">
        {MODULES.filter((m) => m !== "like_comments" || isPage).map((m) => (
          <li key={m} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg bg-subtle/50 px-3 py-2">
            <label htmlFor={`sw-${m}`} className="grid min-h-11 min-w-0 flex-1 basis-32 cursor-pointer content-center gap-0.5 text-sm wrap-anywhere">
              <span className="font-medium">{t.posts[`switch_${m}`]}</span>
              <span className="text-xs text-muted-foreground">{t.posts[`switchHelp_${m}`]}</span>
            </label>
            <span className="flex items-center gap-2 text-xs font-medium">
              {state[m] ? t.posts.on : t.posts.off}
              <Switch id={`sw-${m}`} checked={state[m]} disabled={pending} onCheckedChange={(v) => start(async () => void (await setSwitchAction(accountId, m, Boolean(v))))} />
            </span>
          </li>
        ))}
      </ul>
    </details>
  )
}

function useAction() {
  const [pending, start] = useTransition()
  const run = (fn: () => Promise<Result>) =>
    start(async () => {
      const r = await fn()
      if (!r.ok) toast.error(r.error)
    })
  return { pending, run }
}

export function ApproveButton({ accountId, postId, reviewVersion }: { accountId: string; postId: string; reviewVersion: number }) {
  const { t } = useT()
  const { pending, run } = useAction()
  return (
    <Button className="min-h-11" size="sm" disabled={pending} onClick={() => run(() => approvePostAction(accountId, postId, reviewVersion))}>
      {t.posts.approve}
    </Button>
  )
}

export function PublishButton({ accountId, postId }: { accountId: string; postId: string }) {
  const { t } = useT()
  const [pending, start] = useTransition()
  return (
    <Button
      size="sm"
      className="min-h-11"
      disabled={pending}
      onClick={() =>
        confirm(t.posts.queueConfirm) &&
        start(async () => {
          const r = await publishPostAction(accountId, postId)
          if (!r.ok) toast.error(r.error)
          else toast.success(t.posts.queueSaved)
        })
      }
    >
      {t.posts.publishNow}
    </Button>
  )
}

export function ScheduleForm({ accountId, postId, scheduledFor, timezone }: { accountId: string; postId: string; scheduledFor?: string; timezone: string }) {
  const { t } = useT()
  const [pending, start] = useTransition()
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState("")
  const [min, setMin] = useState("")
  const [error, setError] = useState("")
  if (!open) {
    return (
      <Button className="min-h-11 w-fit" variant="outline" onClick={() => {
        const nextMinute = Math.ceil((Date.now() + 60_000) / 60_000) * 60_000
        setAt(scheduledFor ?? "")
        setMin(zoneInputValue(new Date(nextMinute), timezone))
        setError("")
        setOpen(true)
      }}>
        <CalendarClockIcon aria-hidden /> {scheduledFor ? t.posts.editSchedule : t.posts.schedule}
      </Button>
    )
  }
  return (
    <form
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-lg bg-subtle/60 p-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!at || pending) return
        setError("")
        start(async () => {
          const action = scheduledFor ? reschedulePostAction : schedulePostAction
          const result = await action(accountId, postId, at)
          if (!result.ok) {
            setError(result.code === "schedule_lead_time" || result.code === "validation" ? t.posts.scheduleLead : result.error)
          } else {
            setOpen(false)
            toast.success(t.posts.scheduleSaved)
          }
        })
      }}
    >
      <label className="grid min-w-0 gap-1 text-sm font-medium wrap-anywhere">
        {fmt(t.posts.scheduleAtZone, { zone: timezone })}
        <Input type="datetime-local" value={at} min={min} onChange={(e) => setAt(e.target.value)} required disabled={pending} className="min-h-11 min-w-0 w-full" />
      </label>
      <p className="text-xs text-muted-foreground">{t.posts.scheduleLead}</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button className="min-h-11" type="submit" disabled={pending}>{scheduledFor ? t.posts.saveSchedule : t.posts.schedule}</Button>
        <Button className="min-h-11" type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>{t.posts.cancel}</Button>
      </div>
    </form>
  )
}

export function CancelScheduleButton({ accountId, postId }: { accountId: string; postId: string }) {
  const { t } = useT()
  const { pending, run } = useAction()
  return (
    <Button className="min-h-11" size="sm" variant="outline" disabled={pending} onClick={() => run(() => cancelScheduleAction(accountId, postId))}>
      {t.posts.cancelSchedule}
    </Button>
  )
}

export function DeleteButton({ accountId, postId }: { accountId: string; postId: string }) {
  const { t } = useT()
  const { pending, run } = useAction()
  return (
    <Button className="min-h-11 text-destructive hover:bg-danger-subtle" size="sm" variant="ghost" disabled={pending} onClick={() => confirm(t.posts.deleteConfirm) && run(() => deletePostAction(accountId, postId))}>
      {t.posts.delete}
    </Button>
  )
}

