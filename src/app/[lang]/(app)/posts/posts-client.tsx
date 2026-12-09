"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { useT } from "@/components/i18n"
import { fmt } from "@/lib/i18n/locale"
import { zoneInputValue } from "@/lib/timezone"
import { approvePostAction, cancelScheduleAction, deletePostAction, publishPostAction, reschedulePostAction, schedulePostAction, setSwitchAction, type Result } from "./actions"

const MODULES = ["automation", "posts", "ads", "publishing", "like_comments"] as const

export function Switches({ accountId, state, isPage }: { accountId: string; state: Record<(typeof MODULES)[number], boolean>; isPage?: boolean }) {
  const { t } = useT()
  const [pending, start] = useTransition()
  return (
    <section aria-label={t.posts.switchesTitle} className="grid gap-2 rounded-lg border p-3">
      <h2 className="text-sm font-semibold">{t.posts.switchesTitle}</h2>
      <p className="text-xs text-muted-foreground">{t.posts.switchesHint}</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {MODULES.filter((m) => m !== "like_comments" || isPage).map((m) => (
          <li key={m} className="flex items-center justify-between gap-3 rounded-md bg-muted/50 px-3 py-2">
            <label htmlFor={`sw-${m}`} className="grid gap-0.5 text-sm">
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
    </section>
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
    <Button size="sm" disabled={pending} onClick={() => run(() => approvePostAction(accountId, postId, reviewVersion))}>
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
      }}>{scheduledFor ? t.posts.editSchedule : t.posts.schedule}</Button>
    )
  }
  return (
    <form
      className="grid gap-2 rounded-lg border p-3"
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
      <label className="grid gap-1 text-sm">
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
    <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => cancelScheduleAction(accountId, postId))}>
      {t.posts.cancelSchedule}
    </Button>
  )
}

export function DeleteButton({ accountId, postId }: { accountId: string; postId: string }) {
  const { t } = useT()
  const { pending, run } = useAction()
  return (
    <Button size="sm" variant="outline" disabled={pending} onClick={() => confirm(t.posts.deleteConfirm) && run(() => deletePostAction(accountId, postId))}>
      {t.posts.delete}
    </Button>
  )
}

