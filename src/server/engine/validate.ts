// Checks a graph before it is allowed to go live. Drafts are saved without checks (the
// editor and the Coordinator API both do that); this runs when someone turns the automation
// on. Pure: no database and no React.

import { LIMITS, isValidUrl } from "@/lib/message"
import {
  ACTION_KINDS,
  CONDITION_KINDS,
  END_NODE,
  MAX_ACTIONS,
  ORIGIN_CHANNELS,
  type Condition,
  type FlowAction,
  type Graph,
  type GraphNode,
} from "./graph"

export type GraphIssue = {
  code: "no_start" | "empty" | "duplicate_id" | "missing_target" | "loop_without_wait" | "bad_condition" | "bad_action" | "unreachable" | "empty_text" | "bad_button"
  node?: string
  /** An unreachable node does no harm, so it is only a warning. */
  level: "error" | "warning"
  detail?: string
}

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/
const LEAD_FIELDS = ["name", "phone", "email"]
const WEEK_DAYS = (days: number[] | undefined) => (days?.length ?? 0) > 0 && days!.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)

export function conditionProblem(c: Condition): string | null {
  if (!c || !CONDITION_KINDS.includes(c.kind)) return "kind"
  switch (c.kind) {
    case "has_field":
      return LEAD_FIELDS.includes(c.field) ? null : "field"
    case "has_tag":
      return c.tag?.trim() ? null : "tag"
    case "origin":
      return c.channels?.length && c.channels.every((channel) => (ORIGIN_CHANNELS as readonly string[]).includes(channel)) ? null : "channels"
    case "office_hours":
      if (!WEEK_DAYS(c.days)) return "days"
      return CLOCK.test(c.start) && CLOCK.test(c.end) ? null : "time"
  }
}

export function actionProblem(a: FlowAction): string | null {
  if (!a || !ACTION_KINDS.includes(a.kind)) return "kind"
  if (a.kind === "add_tag" || a.kind === "remove_tag") return a.tag?.trim() ? null : "tag"
  if (a.kind === "set_field") return a.field?.trim() && a.value?.trim() ? null : "field"
  return a.stage?.trim() ? null : "stage"
}

/** Every place a node can lead to, including END_NODE, in the order they appear. */
export function targetsOf(n: GraphNode): string[] {
  if (n.type === "check_follow" || n.type === "condition") return [n.yes, n.no]
  if (n.type === "collect" || n.type === "actions") return [n.next]

  const targets: (string | undefined)[] = [n.next, n.on_max]
  for (const button of n.buttons ?? []) if (button.type === "postback") targets.push(button.next)
  for (const reply of n.quick_replies ?? []) targets.push(reply.next)
  return targets.filter((target): target is string => Boolean(target))
}

/** Nodes that run without waiting; a cycle made only of them would never stop. */
const INSTANT = new Set<GraphNode["type"]>(["check_follow", "condition", "actions"])

export function validateGraph(g: Graph): GraphIssue[] {
  if (!g.nodes?.length) return [{ code: "empty", level: "error" }]

  const issues: GraphIssue[] = []
  const ids = new Set<string>()
  for (const node of g.nodes) {
    if (ids.has(node.id)) issues.push({ code: "duplicate_id", node: node.id, level: "error" })
    ids.add(node.id)
  }
  if (!ids.has(g.start)) issues.push({ code: "no_start", level: "error" })

  for (const node of g.nodes) {
    for (const target of targetsOf(node)) {
      if (target !== END_NODE && !ids.has(target)) issues.push({ code: "missing_target", node: node.id, level: "error", detail: target })
    }

    if (node.type === "condition") {
      const problem = conditionProblem(node.condition)
      if (problem) issues.push({ code: "bad_condition", node: node.id, level: "error", detail: problem })
    }

    if (node.type === "actions") {
      const problem = !node.items?.length || node.items.length > MAX_ACTIONS ? "count" : node.items.map(actionProblem).find(Boolean)
      if (problem) issues.push({ code: "bad_action", node: node.id, level: "error", detail: problem })
    }

    if (node.type === "send_message") {
      for (const button of node.buttons ?? []) {
        if (!button.title.trim()) issues.push({ code: "bad_button", node: node.id, level: "error", detail: "title" })
        else if (button.type === "url" && !isValidUrl(button.url)) issues.push({ code: "bad_button", node: node.id, level: "error", detail: "url" })
      }
      if ((node.buttons?.length ?? 0) > LIMITS.buttons) issues.push({ code: "bad_button", node: node.id, level: "error", detail: "count" })
    }

    if ((node.type === "send_message" || node.type === "collect") && !node.text.trim()) {
      issues.push({ code: "empty_text", node: node.id, level: "error" })
    }
  }

  const loop = firstLoopNode(g.nodes)
  if (loop) issues.push({ code: "loop_without_wait", node: loop, level: "error" })

  const byId = new Map(g.nodes.map((node) => [node.id, node]))
  const reached = new Set<string>()
  const visit = (id: string) => {
    if (reached.has(id) || !byId.has(id)) return
    reached.add(id)
    for (const target of targetsOf(byId.get(id)!)) visit(target)
  }
  visit(g.start)
  for (const node of g.nodes) if (!reached.has(node.id)) issues.push({ code: "unreachable", node: node.id, level: "warning" })

  return issues
}

function firstLoopNode(nodes: GraphNode[]): string | null {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const state = new Map<string, 1 | 2>()

  const visit = (id: string): boolean => {
    if (state.get(id) === 2) return false
    if (state.get(id) === 1) return true
    state.set(id, 1)

    const node = byId.get(id)
    const found = Boolean(node && INSTANT.has(node.type) && targetsOf(node).some((target) => INSTANT.has(byId.get(target)?.type as GraphNode["type"]) && visit(target)))
    state.set(id, 2)
    return found
  }

  for (const node of nodes) if (INSTANT.has(node.type) && visit(node.id)) return node.id
  return null
}

export const hasErrors = (issues: GraphIssue[]) => issues.some((issue) => issue.level === "error")
