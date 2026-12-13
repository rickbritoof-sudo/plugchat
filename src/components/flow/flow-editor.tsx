"use client"

// The visual editor: drag steps, connect them, edit the selected one in the side panel.
// The graph is the single source of truth (React state); the canvas is drawn from it.
// Saving writes a draft only; "Activar" is the owner's approval that makes it live.

import "@xyflow/react/dist/style.css"
import {
  Background,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type OnNodesChange,
  type NodeProps,
} from "@xyflow/react"
import { FlowControls, useFlowControlLabels } from "./flow-controls"
import { useRouter } from "next/navigation"
import { useCallback, useMemo, useRef, useState, useTransition } from "react"
import { toast } from "sonner"
import { FlagIcon, GitBranchIcon, ListChecksIcon, MessageCircleIcon, TagIcon, UserCheckIcon, ZapIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useT } from "@/components/i18n"
import { addNode, connect, disconnect, editorEdges, exitsOf, removeNode, setPos, type NewKind } from "@/lib/flow/edit"
import { COL_W, END_ID, TRIGGER_ID, layoutGraph } from "@/lib/flow/layout"
import type { Graph, GraphNode } from "@/server/engine/graph"
import { hasErrors, validateGraph, type GraphIssue } from "@/server/engine/validate"
import type { FlowLoad } from "@/server/flow-draft"
import { publishFlowAction, resetToFormAction, saveFlowDraftAction } from "@/app/[lang]/(app)/automations/[id]/flow/actions"
import { PhonePreview } from "@/components/mc/phone-preview"
import { graphPreview } from "@/lib/flow/preview"
import { FlowProps, issueText } from "./flow-props"
import { ModeSwitch } from "./mode-switch"
import { StepSymbol } from "./step-symbol"

type Data = {
  node?: GraphNode
  kind: "trigger" | "end" | "step"
  issues: GraphIssue[]
  selected: boolean
  triggerText?: string
}

const handleCls = (on = false) => `size-3.5! border-2! border-card! ${on ? "bg-success!" : "bg-brand!"}`

/** Steps that came from the form have no saved position: the automatic layout gives it. */
function withPositions(g: Graph): Graph {
  const auto = new Map(layoutGraph(g).nodes.map((n) => [n.id, n]))
  let extra = 0
  return {
    ...g,
    nodes: g.nodes.map((n) => {
      if (n.pos) return n
      const a = auto.get(n.id)
      return {
        ...n,
        pos: a ? { x: a.x, y: a.y } : { x: 40 + extra++ * 40, y: 520 },
      }
    }),
  }
}

const caption = (t: ReturnType<typeof useT>["t"]["flow"], n: GraphNode) =>
  n.type === "condition" ? t.condition : n.type === "check_follow" ? t.addFollow : n.type === "collect" ? t.addCollect : n.type === "actions" ? t.addActions : t.addMessage

function Row({ label, handle, kind }: { label: string; handle: string; kind?: "yes" | "no" | "tap" }) {
  return (
    <li className="relative flex items-center justify-between gap-2 rounded-full bg-muted px-3 py-1.5 text-xs font-medium">
      <span className={`truncate ${kind === "yes" ? "text-emerald-800" : ""}`}>{label}</span>
      <Handle id={handle} type="source" position={Position.Right} className={handleCls(kind === "yes")} />
    </li>
  )
}

function StepNode({ data }: NodeProps<Node<Data>>) {
  const { t } = useT()
  const f = t.flow
  const { node, kind, issues, selected } = data
  const ring = selected ? "ring-2 ring-brand" : issues.some((i) => i.level === "error") ? "ring-2 ring-destructive" : "ring-1 ring-border"
  const card = `w-[260px] rounded-lg bg-card p-4 text-sm wrap-anywhere ${ring}`
  if (kind === "trigger")
    return (
      <div className={card}>
        <div className="flex items-center gap-2 text-sm font-semibold">
          <StepSymbol tone="trigger"><ZapIcon aria-hidden /></StepSymbol> {f.triggerTitle}
        </div>
        <p className="mt-2 line-clamp-4" title={data.triggerText}>{data.triggerText}</p>
        <Handle id="next" type="source" position={Position.Right} className={handleCls()} />
      </div>
    )
  if (kind === "end")
    return (
      <div className="flex w-[120px] items-center justify-center gap-2 rounded-full bg-card px-4 py-2 text-xs font-medium text-muted-foreground shadow-card ring-1 ring-black/5">
        <Handle type="target" position={Position.Left} className={handleCls()} />
        <FlagIcon className="size-4" aria-hidden /> {f.end}
      </div>
    )
  if (!node) return null
  const exits = exitsOf(node)
  const Icon =
    node.type === "condition" ? GitBranchIcon : node.type === "check_follow" ? UserCheckIcon : node.type === "collect" ? ListChecksIcon : node.type === "actions" ? TagIcon : MessageCircleIcon
  return (
    <div className={card}>
      <Handle type="target" position={Position.Left} className={handleCls()} />
      <div className="flex items-center justify-between gap-2 text-sm font-semibold">
        <span className="flex items-center gap-2">
          <StepSymbol tone={node.type === "condition" || node.type === "check_follow" ? "condition" : "action"}>
            <Icon aria-hidden />
          </StepSymbol>
          {caption(f, node)}
        </span>
        {issues.length > 0 && (
          <span
            className={`size-2.5 rounded-full ${issues.some((i) => i.level === "error") ? "bg-red-500" : "bg-amber-400"}`}
            aria-label={String(issues.length)}
          />
        )}
      </div>
      {node.type === "condition" && <p className="mt-2 font-medium">{conditionSummary(f, node.condition)}</p>}
      {node.type === "actions" && (
        <ul className="mt-2 grid gap-1 text-xs">
          {node.items.map((a, i) => (
            <li key={i} className="truncate rounded-full bg-success-subtle px-2.5 py-0.5 text-success">
              {actionSummary(f, a)}
            </li>
          ))}
        </ul>
      )}
      {(node.type === "send_message" || node.type === "collect") && <p className="mt-2 line-clamp-3 whitespace-pre-wrap">{node.text || "…"}</p>}
      <ul className="mt-3 grid gap-1.5">
        {node.type === "send_message" &&
          (node.buttons ?? [])
            .filter((b) => b.type !== "postback")
            .map((b) => (
              <li key={b.id} className="truncate rounded-full bg-muted/60 px-3 py-1.5 text-center text-xs text-muted-foreground">
                {b.title || "…"}
              </li>
            ))}
        {exits.map((e) =>
          e.handle === "next" ? (
            <Row key="next" label={f.after} handle="next" />
          ) : e.handle === "limit" ? (
            <Row key="limit" label={f.limit} handle="limit" />
          ) : e.handle === "yes" ? (
            <Row key="yes" label={f.yes} handle="yes" kind="yes" />
          ) : e.handle === "no" ? (
            <Row key="no" label={f.no} handle="no" kind="no" />
          ) : (
            <Row key={e.handle} label={e.label || "…"} handle={e.handle} kind="tap" />
          ),
        )}
      </ul>
    </div>
  )
}

function conditionSummary(f: ReturnType<typeof useT>["t"]["flow"], c: Extract<GraphNode, { type: "condition" }>["condition"]): string {
  if (c.kind === "has_field") return `${f.condHasField}: ${c.field === "name" ? f.nameField : c.field === "phone" ? f.phoneField : f.emailField}`
  if (c.kind === "has_tag") return `${f.condHasTag}: ${c.tag || "…"}`
  if (c.kind === "origin") return `${f.condOrigin}: ${c.channels.length || "…"}`
  return `${f.condHours}: ${c.start}–${c.end}`
}

export function actionSummary(f: ReturnType<typeof useT>["t"]["flow"], a: Extract<GraphNode, { type: "actions" }>["items"][number]): string {
  if (a.kind === "add_tag") return `+ ${f.actionAddTag}: ${a.tag || "…"}`
  if (a.kind === "remove_tag") return `− ${f.actionRemoveTag}: ${a.tag || "…"}`
  if (a.kind === "set_field") return `${a.field || "…"} = ${a.value || "…"}`
  return `→ ${f.actionMoveStage}: ${a.stage || "…"}`
}

const nodeTypes = { step: StepNode }

function Inner({ flow }: { flow: FlowLoad }) {
  const { t } = useT()
  const f = t.flow
  const router = useRouter()
  const rf = useReactFlow()
  const canvas = useRef<HTMLDivElement>(null)
  const controlLabels = useFlowControlLabels()
  const [graph, setGraph] = useState<Graph>(() => withPositions(flow.graph))
  const [selected, setSelected] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [pending, start] = useTransition()
  const [confirm, setConfirm] = useState<null | "form" | "activate">(null)
  const [triggerIssues, setTriggerIssues] = useState<string[]>([])

  const change = useCallback((g: Graph) => {
    setGraph(g)
    setDirty(true)
  }, [])

  const issues = useMemo(() => validateGraph(graph), [graph])
  const preview = useMemo(() => graphPreview(graph, selected), [graph, selected])
  const issuesOf = (id: string) => issues.filter((i) => i.node === id)
  const triggerText = flow.trigger.words.length ? flow.trigger.words.map((w) => `“${w}”`).join(", ") : `@${flow.username}`

  const { nodes, edges } = useMemo(() => {
    const xs = graph.nodes.map((n) => n.pos?.x ?? 0)
    const startPos = graph.nodes.find((n) => n.id === graph.start)?.pos ?? {
      x: COL_W,
      y: 0,
    }
    const nodes: Node<Data>[] = [
      {
        id: TRIGGER_ID,
        type: "step",
        position: { x: startPos.x - COL_W, y: startPos.y },
        data: {
          kind: "trigger",
          issues: [],
          selected: selected === TRIGGER_ID,
          triggerText,
        },
        draggable: false,
        deletable: false,
      },
      ...graph.nodes.map<Node<Data>>((n) => ({
        id: n.id,
        type: "step",
        position: n.pos ?? { x: 0, y: 0 },
        data: {
          node: n,
          kind: "step",
          issues: issues.filter((i) => i.node === n.id),
          selected: selected === n.id,
        },
        deletable: n.id !== graph.start,
      })),
      {
        id: END_ID,
        type: "step",
        position: { x: Math.max(0, ...xs) + COL_W, y: startPos.y },
        data: { kind: "end", issues: [], selected: false },
        draggable: false,
        deletable: false,
      },
    ]
    const edges: Edge[] = editorEdges(graph).map((e) => {
      const yes = e.handle === "yes"
      return {
        id: e.id,
        source: e.from,
        sourceHandle: e.handle,
        target: e.to,
        type: "smoothstep",
        label: e.label ?? (yes ? f.yes : e.handle === "no" ? f.no : e.handle === "limit" ? f.limit : undefined),
        data: { from: e.from, handle: e.handle },
        style: {
          strokeWidth: 1.75,
          stroke: yes ? "#047857" : "#94a3b8",
          strokeDasharray: e.handle === "limit" ? "5 4" : undefined,
        },
        labelStyle: { fontSize: 11, fontWeight: 500 },
        labelBgStyle: { fill: "#fff" },
        labelBgBorderRadius: 999,
        labelBgPadding: [8, 3],
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: yes ? "#047857" : "#94a3b8",
        },
        deletable: e.from !== TRIGGER_ID,
      }
    })
    return { nodes, edges }
  }, [graph, issues, selected, f, triggerText])

  const onNodesChange = useCallback<OnNodesChange<Node<Data>>>(
    (changes) => {
      let g = graph
      let moved = false
      for (const c of changes) {
        if (c.type === "position" && c.position && c.id !== TRIGGER_ID && c.id !== END_ID) {
          g = setPos(g, c.id, c.position)
          moved = true
        }
      }
      if (moved) change(g)
    },
    [graph, change],
  )

  const add = (kind: NewKind) => {
    const bounds = canvas.current?.getBoundingClientRect()
    if (!bounds) return
    const center = rf.screenToFlowPosition({
      x: bounds.left + bounds.width / 2,
      y: bounds.top + bounds.height / 2,
    })
    // React Flow positions a node by its upper-left corner. The cards are 260px wide.
    const r = addNode(graph, kind, { x: center.x - 130, y: center.y - 48 })
    if (!r) return
    change(r.graph)
    setSelected(r.id)
  }

  const save = (after?: () => void) =>
    start(async () => {
      const r = await saveFlowDraftAction(flow.id, graph)
      if (!r.ok) return void toast.error(f.saveError)
      setDirty(false)
      toast.success(f.saved)
      after?.()
    })

  const activate = () =>
    start(async () => {
      setConfirm(null)
      const r = await publishFlowAction(flow.id, graph)
      if (r.ok) {
        setDirty(false)
        toast.success(f.activated)
        router.push(`/automations/${flow.id}`)
        return
      }
      setTriggerIssues(r.triggerIssues ?? [])
      toast.error(f.activateBlocked)
    })

  const toForm = () =>
    start(async () => {
      setConfirm(null)
      await resetToFormAction(flow.id)
      router.push(`/automations/${flow.id}/edit`)
    })

  const sel = graph.nodes.find((n) => n.id === selected)
  const blocking = issues.filter((i) => i.level === "error")

  return (
    <div className="grid min-w-0 gap-4">
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h1 className="min-w-0 text-xl leading-tight wrap-anywhere">{flow.name}</h1>
          <ModeSwitch
            current="visual"
            t={f}
            onForm={() => (flow.kind === "flow" || dirty ? setConfirm("form") : router.push(`/automations/${flow.id}/edit`))}
          />
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2 max-sm:w-full">
          {dirty && <span role="status" className="text-xs font-medium text-warning max-sm:w-full">{f.dirty}</span>}
          <Button className="min-h-11 max-sm:flex-1" variant="outline" loading={pending} disabled={!dirty} onClick={() => save()}>
            {f.save}
          </Button>
          <Button className="min-h-11 max-sm:flex-1" loading={pending} disabled={hasErrors(issues)} onClick={() => setConfirm("activate")}>
            {f.activate}
          </Button>
        </div>
      </header>

      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="workspace-surface grid min-w-0 grid-rows-[auto_minmax(0,1fr)] self-start overflow-hidden xl:sticky xl:top-4">
          <div role="group" aria-label={f.palette} className="flex flex-wrap items-center gap-1 border-b border-border p-2 sm:gap-1.5">
            <span className="w-full px-2 py-1 text-xs font-medium text-muted-foreground sm:w-auto">{f.palette}</span>
            {(
              [
                ["send_message", f.addMessage, MessageCircleIcon],
                ["condition", f.addCondition, GitBranchIcon],
                ["check_follow", f.addFollow, UserCheckIcon],
                ["collect", f.addCollect, ListChecksIcon],
                ["actions", f.addActions, TagIcon],
              ] as const
            ).map(([k, label, Icon]) => (
              <Button key={k} size="sm" variant="ghost" className="min-h-11 rounded-lg px-2 hover:bg-brand-subtle hover:text-on-brand-subtle sm:min-h-9" onClick={() => add(k)}>
                <Icon aria-hidden /> {label}
              </Button>
            ))}
          </div>
          <div ref={canvas} className="h-[clamp(22rem,50svh,34rem)] min-w-0 bg-subtle/40 xl:h-[max(26rem,calc(100svh-16rem))]">
            <ReactFlow
              className="light"
              ariaLabelConfig={controlLabels}
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodesChange={onNodesChange}
              onConnect={(c: Connection) => c.source && c.target && change(connect(graph, c.source, c.sourceHandle ?? "next", c.target))}
              isValidConnection={(c) => c.target !== TRIGGER_ID && c.source !== c.target}
              onNodesDelete={(del) => change(del.reduce((g, n) => removeNode(g, n.id), graph))}
              onEdgesDelete={(del) => change(del.reduce((g, e) => (e.data ? disconnect(g, String(e.data.from), String(e.data.handle)) : g), graph))}
              onNodeClick={(_, n) => setSelected(n.id)}
              onPaneClick={() => setSelected(null)}
              fitView
              fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
              minZoom={0.2}
              maxZoom={1.6}
              deleteKeyCode={["Backspace", "Delete"]}
              proOptions={{ hideAttribution: true }}
            >
              <Background gap={22} size={1} color="#cbd5e1" />
              <FlowControls />
              <MiniMap pannable zoomable className="hidden! rounded-lg sm:block!" />
            </ReactFlow>
          </div>
        </div>

        <div className="grid min-w-0 content-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-1">
          <aside className="workspace-surface grid content-start gap-4 self-start p-4 wrap-anywhere" aria-label={f.propsTitle}>
            {sel ? (
              <FlowProps
                graph={graph}
                catalog={flow.catalog}
                node={sel}
                issues={issuesOf(sel.id)}
                onChange={change}
                onDelete={() => {
                  change(removeNode(graph, sel.id))
                  setSelected(null)
                }}
              />
            ) : selected === TRIGGER_ID ? (
              <div className="grid gap-3">
                <h2 className="text-base">{f.triggerTitle}</h2>
                <p className="text-sm">{triggerText}</p>
                <p className="text-sm text-muted-foreground">{f.triggerHint}</p>
                <button
                  type="button"
                  className="min-h-11 w-fit text-left text-sm font-medium text-link hover:underline"
                  onClick={() => (dirty ? save(() => router.push(`/automations/${flow.id}/edit`)) : router.push(`/automations/${flow.id}/edit`))}
                >
                  {f.triggerEdit}
                </button>
              </div>
            ) : (
              <div className="grid gap-4">
                <h2 className="text-base font-semibold">{f.propsTitle}</h2>
                <p className="text-sm text-muted-foreground">{f.propsEmpty}</p>
                {(blocking.length > 0 || triggerIssues.length > 0) && (
                  <div className="grid gap-1.5">
                    <h2 className="text-sm font-medium">{f.problems}</h2>
                    <ul className="grid gap-1 rounded-md bg-warning-subtle p-3 text-sm text-warning">
                      {[...new Set(blocking.map((i) => issueText(f, i)))].map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                      {triggerIssues.map((m, k) => (
                        <li key={`t${k}`}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </aside>
          <section aria-label={f.previewTitle} className="grid min-w-0 content-start justify-items-center gap-3">
            <h2 className="text-sm font-medium text-muted-foreground">{f.previewTitle}</h2>
            <PhonePreview username={flow.username} comment={triggerText} messages={preview} />
          </section>
        </div>
      </div>

      <Dialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirm === "form" ? f.toFormTitle : f.activate}</DialogTitle>
            <DialogDescription>{confirm === "form" ? f.toFormText : f.activateConfirm}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>{f.cancel}</DialogClose>
            {confirm === "form" ? (
              <Button variant="destructive" loading={pending} onClick={toForm}>
                {f.toFormConfirm}
              </Button>
            ) : (
              <Button loading={pending} onClick={activate}>
                {f.activate}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export function FlowEditor({ flow }: { flow: FlowLoad }) {
  return (
    <ReactFlowProvider>
      <Inner flow={flow} />
    </ReactFlowProvider>
  )
}
