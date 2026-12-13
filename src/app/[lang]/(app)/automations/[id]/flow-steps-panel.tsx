import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"
import { OpsEmpty, OpsSection } from "@/components/mc/ops"
import type { Graph } from "@/server/engine/graph"
import { layoutGraph } from "@/lib/flow/layout"
import type { FlowSteps, StuckPerson } from "@/server/flow-steps"
import { fmt } from "@/lib/i18n/locale"

type L = Record<string, string>

/** Where people stop: one row per step with how many reached it, are waiting, did not answer. */
export function FlowStepsPanel({
  id,
  graph,
  steps,
  people,
  labels: t,
  nodeNames,
}: {
  id: string
  graph: Graph
  steps: FlowSteps
  people: StuckPerson[]
  labels: L
  nodeNames: L
}) {
  const order = layoutGraph(graph)
    .nodes.filter((n) => n.kind === "node")
    .sort((a, b) => a.x - b.x || a.y - b.y)
  const stat = new Map(steps.steps.map((s) => [s.nodeId, s]))
  const max = Math.max(1, ...steps.steps.map((s) => s.reached))
  const name = (nodeId: string) => nodeNames[nodeId] ?? nodeId
  return (
    <OpsSection
      id="etapas"
      title={t.stepsTitle}
      action={
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {t.stepsStuckAfter}
          {[6, 24, 72].map((h) => (
            <Link
              key={h}
              href={`/automations/${id}?parado=${h}`}
              aria-current={h === steps.stuckHours ? "true" : undefined}
              className={buttonVariants({ variant: h === steps.stuckHours ? "default" : "outline", size: "sm", className: "min-w-11 tabular-nums max-sm:min-h-11" })}
            >
              {h}
              {t.stepsHourUnit}
            </Link>
          ))}
        </div>
      }
    >
      <p className="-mt-1 text-sm text-muted-foreground">{t.stepsHint}</p>
      {!steps.steps.length ? (
        <OpsEmpty>{t.stepsNone}</OpsEmpty>
      ) : (
        <ol className="workspace-surface grid gap-4 p-4 tabular-nums wrap-anywhere">
          {order.map((n) => {
            const s = stat.get(n.id)
            const reached = s?.reached ?? 0
            return (
              <li key={n.id} className="grid gap-2">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
                  <span className="font-medium">{name(n.id)}</span>
                  <span className="flex flex-wrap gap-x-4 gap-y-1 text-[0.8125rem] text-muted-foreground">
                    <span>{t.stepsReached} <b className="text-foreground">{reached}</b></span>
                    <span>{t.stepsWaiting} <b className="text-foreground">{s?.waiting ?? 0}</b></span>
                    <span>{t.stepsStuck} <b className={s?.stuck ? "text-warning" : "text-foreground"}>{s?.stuck ?? 0}</b></span>
                    <span>{t.stepsDropped} <b className="text-foreground">{s?.dropped ?? 0}</b></span>
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <div className="h-full rounded-full bg-primary" style={{ width: `${(reached / max) * 100}%` }} />
                </div>
              </li>
            )
          })}
          <li className="border-t border-border pt-3 text-sm text-muted-foreground">
            {t.stepsDone}: <b className="text-foreground">{steps.done}</b>
          </li>
        </ol>
      )}
      {people.length > 0 && (
        <div className="grid gap-2">
          <h3 className="text-sm leading-snug font-semibold">
            {t.stepsPeople} ({t.stepsStuckAfter} {steps.stuckHours}
            {t.stepsHourUnit})
          </h3>
          <ul className="workspace-surface grid divide-y divide-border px-4 wrap-anywhere">
            {people.map((p) => (
              <li key={p.contactId} className="flex flex-wrap items-center justify-between gap-x-3 py-2 text-sm">
                <span>
                  <b className="font-medium">{p.name ?? (p.username ? `@${p.username}` : "—")}</b>{" "}
                  <span className="text-muted-foreground">
                    · {name(p.nodeId)} · {fmt(t.stepsAgo, { n: String(p.hours) })}
                  </span>
                </span>
                <Link href={`/inbox?c=${p.contactId}`} className="inline-flex min-h-11 items-center font-medium text-link hover:underline sm:min-h-8">
                  {t.stepsOpenInbox}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </OpsSection>
  )
}
