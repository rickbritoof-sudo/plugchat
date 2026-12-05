// Normaliza qualquer grafo vindo do editor ou da API do Coordenador para a forma que o
// motor confia, ou null. Ajusta tamanhos e descarta campos desconhecidos; dizer se o
// grafo pode ir ao ar é papel de validateGraph, não deste módulo.

import { LIMITS } from "@/lib/message"
import { LEAD_FIELDS, type LeadField } from "@/lib/wizard"
import {
  ACTION_KINDS,
  CONDITION_KINDS,
  MAX_ACTIONS,
  MAX_EXTRAS,
  ORIGIN_CHANNELS,
  type Condition,
  type FlowAction,
  type Graph,
  type GraphButton,
  type GraphNode,
  type NodePos,
} from "./graph"

export const MAX_NODES = 60

const text = (value: unknown, max: number): string => (typeof value === "string" ? value.slice(0, max) : "")
const optional = (value: unknown): string | undefined => {
  const s = text(value, 60)
  return s ? s : undefined
}
const identifier = (value: unknown): string => text(value, 40).replace(/[^\w-]/g, "")
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" ? (value as Record<string, unknown>) : {})

/** Inteiro entre min e max; qualquer outra coisa cai no padrão. */
function integer(value: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

function belongs<T extends string>(allowed: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
}

function position(value: unknown): NodePos | undefined {
  const raw = record(value)
  return Number.isFinite(raw.x) && Number.isFinite(raw.y) ? { x: Math.round(raw.x as number), y: Math.round(raw.y as number) } : undefined
}

function condition(value: unknown): Condition {
  const raw = record(value)
  if (belongs(CONDITION_KINDS, raw.kind)) {
    switch (raw.kind) {
      case "has_tag":
        return { kind: "has_tag", tag: text(raw.tag, 60) }
      case "origin":
        return {
          kind: "origin",
          channels: list(raw.channels).filter((c): c is string => belongs(ORIGIN_CHANNELS, c)),
        }
      case "office_hours":
        return {
          kind: "office_hours",
          days: list(raw.days).filter((d): d is number => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6),
          start: text(raw.start, 5),
          end: text(raw.end, 5),
        }
    }
  }
  return {
    kind: "has_field",
    field: belongs(LEAD_FIELDS as unknown as readonly LeadField[], raw.field) ? raw.field : "phone",
  }
}

function action(value: unknown): FlowAction | null {
  const raw = record(value)
  if (!belongs(ACTION_KINDS, raw.kind)) return null
  switch (raw.kind) {
    case "add_tag":
    case "remove_tag":
      return { kind: raw.kind, tag: text(raw.tag, 60) }
    case "set_field":
      return { kind: "set_field", field: text(raw.field, 40).replace(/[^\w]/g, ""), value: text(raw.value, 200) }
    case "move_stage":
      return { kind: "move_stage", stage: text(raw.stage, 40) }
  }
}

function button(value: unknown): GraphButton | null {
  const raw = record(value)
  const id = identifier(raw.id)
  if (!id) return null
  const title = text(raw.title, LIMITS.buttonTitle)
  if (raw.type === "url") return { id, type: "url", title, url: text(raw.url, 500) }
  if (raw.type === "profile") return { id, type: "profile", title }
  return { id, type: "postback", title, next: optional(raw.next) }
}

type NodeCleaner = (raw: Record<string, unknown>, base: { id: string; pos?: NodePos }) => GraphNode

const cleanSendMessage: NodeCleaner = (raw, base) => {
  const buttons = list(raw.buttons)
    .map(button)
    .filter((b): b is GraphButton => b !== null)
    .slice(0, LIMITS.buttons)
  const quick = list(raw.quick_replies)
    .map((item) => {
      const q = record(item)
      return { id: identifier(q.id), title: text(q.title, LIMITS.quickReplyTitle), next: optional(q.next) }
    })
    .filter((q) => q.id)
    .slice(0, LIMITS.quickReplies)
  const steps = ["dm_sent", "follow_asked", "link_sent", "reminder_sent"] as const
  return {
    ...base,
    type: "send_message",
    text: text(raw.text, LIMITS.text),
    ...(raw.private_reply ? { private_reply: true as const } : {}),
    ...(buttons.length ? { buttons } : {}),
    ...(quick.length ? { quick_replies: quick } : {}),
    ...(optional(raw.next) ? { next: optional(raw.next) } : {}),
    ...(raw.max_loops
      ? {
          max_loops: integer(raw.max_loops, 1, 10, 1),
          on_max: optional(raw.on_max),
        }
      : {}),
    ...(belongs(steps, raw.step) ? { step: raw.step } : {}),
    ...(raw.handoff ? { handoff: true as const } : {}),
  }
}

const cleanCheckFollow: NodeCleaner = (raw, base) => ({
  ...base,
  type: "check_follow",
  yes: text(raw.yes, 60),
  no: text(raw.no, 60),
})

const cleanCondition: NodeCleaner = (raw, base) => ({
  ...base,
  type: "condition",
  condition: condition(raw.condition),
  yes: text(raw.yes, 60),
  no: text(raw.no, 60),
})

const cleanActions: NodeCleaner = (raw, base) => ({
  ...base,
  type: "actions",
  items: list(raw.items)
    .map(action)
    .filter((a): a is FlowAction => a !== null)
    .slice(0, MAX_ACTIONS),
  next: text(raw.next, 60),
})

const cleanCollect: NodeCleaner = (raw, base) => {
  const labels = record(raw.labels)
  const consent = record(raw.email_consent)
  const ask = text(consent.ask, LIMITS.text).trim()
  const emailConsent = raw.email_consent && ask
    ? {
        ask,
        yes: text(consent.yes, LIMITS.quickReplyTitle) || "Sim",
        no: text(consent.no, LIMITS.quickReplyTitle) || "Não",
      }
    : null
  const extras = list(raw.extras)
    .map((item) => {
      const e = record(item)
      return {
        field: text(e.field, 40).replace(/[^\w]/g, ""),
        ask: text(e.ask, LIMITS.text),
        ...(e.optional ? { optional: true as const } : {}),
      }
    })
    .filter((e) => e.field)
    .slice(0, MAX_EXTRAS)
  return {
    ...base,
    type: "collect",
    text: text(raw.text, LIMITS.text),
    fields: list(raw.fields).filter((f): f is LeadField => belongs(LEAD_FIELDS as unknown as readonly LeadField[], f)),
    retry_text: text(raw.retry_text, LIMITS.text),
    labels: {
      name: text(labels.name, 30),
      phone: text(labels.phone, 30),
      email: text(labels.email, 30),
    },
    max_asks: integer(raw.max_asks, 1, 5, 3),
    ...(extras.length ? { extras, skip_label: text(raw.skip_label, 20) || undefined } : {}),
    ...(emailConsent ? { email_consent: emailConsent } : {}),
    next: text(raw.next, 60),
  }
}

const CLEANERS: Record<string, NodeCleaner> = {
  send_message: cleanSendMessage,
  check_follow: cleanCheckFollow,
  condition: cleanCondition,
  actions: cleanActions,
  collect: cleanCollect,
}

export function cleanGraph(raw: unknown): Graph | null {
  const source = record(raw)
  const nodes: GraphNode[] = []
  for (const item of list(source.nodes).slice(0, MAX_NODES)) {
    const node = record(item)
    const id = identifier(node.id)
    if (!id) return null
    const cleaner = CLEANERS[text(node.type, 20)]
    if (!cleaner) return null
    nodes.push(cleaner(node, { id, pos: position(node.pos) }))
  }
  const start = text(source.start, 60)
  return nodes.length && start ? { start, nodes } : null
}
