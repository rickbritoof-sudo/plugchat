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
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {t.stepsStuckAfter}
          {[6, 24, 72].map((h) => (
            <Link
              key={h}
              href={`/automations/${id}?parado=${h}`}
              className={buttonVariants({ variant: h === steps.stuckHours ? "default" : "outline", size: "sm" })}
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
        <ol className="grid gap-2 workspace-surface p-4">
          {order.map((n) => {
            const s = stat.get(n.id)
            const reached = s?.reached ?? 0
            return (
              <li key={n.id} className="grid gap-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
                  <span className="font-medium">{name(n.id)}</span>
                  <span className="text-muted-foreground">
                    {t.stepsReached} <b className="text-foreground">{reached}</b> · {t.stepsWaiting} <b className="text-foreground">{s?.waiting ?? 0}</b> ·{" "}
                    {t.stepsStuck} <b className="text-foreground">{s?.stuck ?? 0}</b> · {t.stepsDropped} <b className="text-foreground">{s?.dropped ?? 0}</b>
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <div className="h-full rounded-full bg-primary" style={{ width: `${(reached / max) * 100}%` }} />
                </div>
              </li>
            )
          })}
          <li className="text-sm text-muted-foreground">
            {t.stepsDone}: <b className="text-foreground">{steps.done}</b>
          </li>
        </ol>
      )}
      {people.length > 0 && (
        <div className="grid gap-2">
          <h3 className="text-[0.6875rem] leading-none font-medium tracking-wide text-muted-foreground uppercase">
            {t.stepsPeople} ({t.stepsStuckAfter} {steps.stuckHours}
            {t.stepsHourUnit})
          </h3>
          <ul className="grid gap-1.5 workspace-surface p-2">
            {people.map((p) => (
              <li key={p.contactId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-sm hover:bg-muted">
                <span>
                  <b className="font-medium">{p.name ?? (p.username ? `@${p.username}` : "—")}</b>{" "}
                  <span className="text-muted-foreground">
                    · {name(p.nodeId)} · {fmt(t.stepsAgo, { n: String(p.hours) })}
                  </span>
                </span>
                <Link href={`/inbox?c=${p.contactId}`} className="text-xs font-medium text-primary hover:underline">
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
