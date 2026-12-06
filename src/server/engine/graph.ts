// The shape of an automation and how a step becomes an Instagram message. Both the wizard
// and the visual editor produce this same graph, and the engine is the only consumer.

import type { IgMessage } from "../instagram"
import type { LeadField } from "@/lib/wizard"

/** Milestones shown in the funnel report. */
export type FunnelStep = "dm_sent" | "follow_asked" | "link_sent" | "reminder_sent"

export type GraphButton =
  | { id: string; type: "postback"; title: string; next?: string }
  | { id: string; type: "url"; title: string; url: string }
  | { id: string; type: "profile"; title: string }

/** Canvas coordinates. The engine never reads them. */
export type NodePos = { x: number; y: number }

export type SendMessageNode = {
  id: string
  pos?: NodePos
  type: "send_message"
  /** A private reply answers a comment instead of an open conversation. */
  private_reply?: boolean
  text: string
  buttons?: GraphButton[]
  quick_replies?: { id: string; title: string; next?: string }[]
  next?: string
  /** Times this step may repeat in one run; 0 or absent means no limit. */
  max_loops?: number
  on_max?: string
  step?: FunnelStep
  /** After sending, the conversation is handed to a person. */
  handoff?: boolean
  /** Marks a question of a collect step; its quick replies are read as typed answers. */
  input?: true
}

export type CheckFollowNode = { id: string; pos?: NodePos; type: "check_follow"; yes: string; no: string }

/** One additional question, about any field the account has. */
export type CollectExtra = { field: string; ask: string; optional?: boolean }
export const MAX_EXTRAS = 5

export type EmailConsent = { ask: string; yes: string; no: string }

/**
 * Asks for the person's data and waits. What is recognised is saved on the contact; what is
 * still missing is asked again, up to `max_asks` times in all. If it is still missing after
 * that, the conversation goes to the team instead of continuing to `next`.
 */
export type CollectNode = {
  id: string
  pos?: NodePos
  type: "collect"
  text: string
  fields: LeadField[]
  /** Retry text; `{missing}` is replaced by the labels of what is missing. */
  retry_text: string
  labels: Record<LeadField, string>
  max_asks: number
  extras?: CollectExtra[]
  skip_label?: string
  email_consent?: EmailConsent
  next: string
}

/**
 * A plain fact about the person, never an AI guess:
 *  - has_field: name, phone or e-mail is already on the contact
 *  - has_tag: the contact carries this tag in this account
 *  - origin: the first channel the contact came through
 *  - office_hours: now is inside the owner's schedule, in the owner's time zone
 */
export type Condition =
  | { kind: "has_field"; field: LeadField }
  | { kind: "has_tag"; tag: string }
  | { kind: "origin"; channels: string[] }
  | { kind: "office_hours"; days: number[]; start: string; end: string }

export const CONDITION_KINDS = ["has_field", "has_tag", "origin", "office_hours"] as const
export const ORIGIN_CHANNELS = [
  "instagram_comment",
  "instagram_dm",
  "instagram_story",
  "facebook_comment",
  "facebook_dm",
  "whatsapp",
  "threads",
  "manual",
] as const

/** If/else: `yes` when the fact is true, `no` otherwise. */
export type ConditionNode = { id: string; pos?: NodePos; type: "condition"; condition: Condition; yes: string; no: string }

/** A change made to the contact without sending a message. */
export type FlowAction =
  | { kind: "add_tag"; tag: string }
  | { kind: "remove_tag"; tag: string }
  | { kind: "set_field"; field: string; value: string }
  | { kind: "move_stage"; stage: string }

export const ACTION_KINDS = ["add_tag", "remove_tag", "set_field", "move_stage"] as const
export const MAX_ACTIONS = 8

/** Applies `items` in order and continues to `next`; never waits and never sends. */
export type ActionsNode = { id: string; pos?: NodePos; type: "actions"; items: FlowAction[]; next: string }

export type GraphNode = SendMessageNode | CheckFollowNode | CollectNode | ConditionNode | ActionsNode

export type Graph = { start: string; nodes: GraphNode[] }

/** A `next`/`yes`/`no` pointing here ends the run successfully. */
export const END_NODE = "end"

export function findNode(g: Graph, id: string | null | undefined): GraphNode | undefined {
  if (!id) return undefined
  return g.nodes.find((node) => node.id === id)
}

/** A step pauses the run only when it offers something the person can tap. */
export function waitsForTap(node: SendMessageNode): boolean {
  const hasPostback = node.buttons?.some((button) => button.type === "postback")
  return Boolean(hasPostback || node.quick_replies?.length)
}

/** Which node follows a tapped button or quick reply, and whether the id exists at all. */
export function nextAfterTap(node: SendMessageNode, buttonId: string): { found: boolean; next?: string } {
  const button = node.buttons?.find((candidate) => candidate.id === buttonId)
  if (button) return { found: true, next: button.type === "postback" ? button.next : undefined }

  const reply = node.quick_replies?.find((candidate) => candidate.id === buttonId)
  if (reply) return { found: true, next: reply.next }

  return { found: false }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const RETRY_PAYLOAD = /^r:([^:]+):([\w-]{1,40})$/
const INPUT_PAYLOAD = /^c:([^:]+):[\w-]{1,40}$/

export const payloadFor = (runId: string, buttonId: string) => `r:${runId}:${buttonId}`

/** The payload of a quick reply that answers a collect question. */
export function parseInputPayload(payload: string | undefined): { runId: string } | null {
  const match = payload?.match(INPUT_PAYLOAD)
  return match && UUID.test(match[1]) ? { runId: match[1] } : null
}

export function parsePayload(payload: string | undefined): { runId: string; buttonId: string } | null {
  const match = payload?.match(RETRY_PAYLOAD)
  return match && UUID.test(match[1]) ? { runId: match[1], buttonId: match[2] } : null
}

/** `profileUrl` is where a "profile" button goes; Instagram's profile by default. */
export function toIgMessage(node: SendMessageNode, runId: string, username: string, profileUrl?: string): IgMessage {
  if (node.buttons?.length) {
    return {
      attachment: {
        type: "template",
        payload: {
          template_type: "button",
          text: node.text,
          buttons: node.buttons.map((button) => {
            if (button.type === "postback") {
              return { type: "postback" as const, title: button.title, payload: payloadFor(runId, button.id) }
            }
            const url = button.type === "url" ? button.url : (profileUrl ?? `https://www.instagram.com/${username}`)
            return { type: "web_url" as const, title: button.title, url }
          }),
        },
      },
    }
  }

  if (node.quick_replies?.length) {
    return {
      text: node.text,
      quick_replies: node.quick_replies.map((reply) => ({
        content_type: "text" as const,
        title: reply.title,
        payload: node.input ? `c:${runId}:${reply.id}` : payloadFor(runId, reply.id),
      })),
    }
  }

  return { text: node.text }
}

/** The classic flow: comment → DM → "do you follow me?" → link. */
export function commentToDmGraph(options: {
  opening: string
  openingButton: string
  followPrompt: string
  followedButton: string
  linkText: string
  links: { title: string; url: string }[]
  /** 0 means "ask until they follow"; absent means three asks. */
  maxFollowAsks?: number
  profileButton?: string
}): Graph {
  const unlimited = options.maxFollowAsks === 0
  const asks = options.maxFollowAsks ?? 3

  return {
    start: "open",
    nodes: [
      {
        id: "open",
        type: "send_message",
        private_reply: true,
        text: options.opening,
        buttons: [{ id: "yes", type: "postback", title: options.openingButton, next: "check" }],
        step: "dm_sent",
      },
      { id: "check", type: "check_follow", yes: "link", no: "ask" },
      {
        id: "ask",
        type: "send_message",
        text: options.followPrompt,
        buttons: [
          { id: "profile", type: "profile", title: options.profileButton ?? "Ir al perfil" },
          { id: "done", type: "postback", title: options.followedButton, next: "check" },
        ],
        ...(unlimited ? {} : { max_loops: asks, on_max: "link" }),
        step: "follow_asked",
      },
      {
        id: "link",
        type: "send_message",
        text: options.linkText,
        buttons: options.links.slice(0, 3).map((link, index) => ({
          id: `l${index}`,
          type: "url" as const,
          title: link.title,
          url: link.url,
        })),
        step: "link_sent",
      },
    ],
  }
}
