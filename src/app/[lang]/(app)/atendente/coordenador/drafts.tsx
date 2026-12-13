"use client"

import { useTransition } from "react"
import { BookOpenIcon, CheckIcon, ScaleIcon, XIcon } from "lucide-react"
import { toast } from "sonner"
import { OpsEmpty, OpsPill, OpsRow } from "@/components/mc/ops"
import { Button } from "@/components/ui/button"
import { useT } from "@/components/i18n"
import { approveDraft, rejectDraft } from "./actions"

export type DraftView = { id: string; kind: "example" | "rule"; question: string; answer: string; when: string; agent: string }

export function Drafts({ drafts, showAgent }: { drafts: DraftView[]; showAgent: boolean }) {
  const { t } = useT()
  const a = t.ai
  if (!drafts.length) return <OpsEmpty>{a.coordDraftsEmpty}</OpsEmpty>
  return (
    <ul className="grid">
      {drafts.map((d) => (
        <Draft key={d.id} draft={d} showAgent={showAgent} />
      ))}
    </ul>
  )
}

function Draft({ draft: d, showAgent }: { draft: DraftView; showAgent: boolean }) {
  const { t } = useT()
  const a = t.ai
  const [pending, start] = useTransition()
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      const r = await fn()
      if (r.ok) toast.success(done)
      else toast.error(r.error ?? a.lessonNotFound)
    })
  const Icon = d.kind === "rule" ? ScaleIcon : BookOpenIcon
  return (
    <OpsRow className="grid grid-cols-1 gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <OpsPill tone={d.kind === "rule" ? "blue" : "neutral"}>
          <Icon className="size-3" aria-hidden />
          {d.kind === "rule" ? a.lessonRule : a.lessonExample}
        </OpsPill>
        {showAgent && d.agent && <span className="text-xs text-muted-foreground">{d.agent}</span>}
        <span className="text-xs text-muted-foreground tabular-nums">{d.when}</span>
      </div>
      {d.kind === "example" && d.question && <p className="text-sm text-muted-foreground">“{d.question}”</p>}
      <p className="text-sm whitespace-pre-wrap text-foreground">{d.answer}</p>
      <div className="flex flex-wrap gap-1.5">
        <Button type="button" size="sm" loading={pending} onClick={() => run(() => approveDraft(d.id), a.coordApproved)}>
          <CheckIcon aria-hidden /> {a.coordApprove}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => run(() => rejectDraft(d.id), a.coordRejected)}>
          <XIcon aria-hidden /> {a.coordReject}
        </Button>
      </div>
    </OpsRow>
  )
}
