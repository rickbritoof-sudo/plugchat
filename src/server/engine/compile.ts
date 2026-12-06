// Bridges the wizard and the graph: from the wizard state to the nodes and trigger the engine
// runs, and back so an automation created elsewhere opens in the wizard.

import { normalizeKeyword } from "@/lib/keywords"
import {
  askDataOn,
  defaultWizard,
  hasNextStep,
  LEAD_FIELDS,
  LEAD_MAX_ASKS,
  linkOn,
  type ExtraButton,
  type Wizard,
} from "@/lib/wizard"
import { getMessages } from "@/lib/i18n"
import type { Locale } from "@/lib/i18n/locale"
import { END_NODE, type Graph, type GraphButton, type GraphNode, type SendMessageNode } from "./graph"

export type CompiledTrigger = {
  post_scope: "specific" | "any" | "next"
  media_ids: string[]
  keywords_include: string[]
  keywords_exclude: string[]
  match: "any" | "contains"
  public_replies: string[]
}

/** Same word list, no duplicates, comparison-ready. */
const keywordList = (words: string[]) => [...new Set(words.map(normalizeKeyword).filter(Boolean))]

/** `locale` decides the fixed texts the person receives, such as the profile button. */
export function compileWizard(w: Wizard, locale: Locale = "es"): { graph: Graph; trigger: CompiledTrigger } {
  const t = getMessages(locale)
  const extras = w.opening.extra ?? []

  // Where each branch lands once the person follows (or immediately after the opening).
  const afterLink = linkOn(w) ? "link" : END_NODE
  const afterFollow = askDataOn(w) ? "data" : afterLink

  const buttons: GraphButton[] = hasNextStep(w)
    ? [{ id: "yes", type: "postback", title: w.opening.button.trim(), next: w.askFollow.on ? "check" : afterFollow }]
    : []

  extras.forEach((extra, index) => {
    buttons.push(
      extra.kind === "url"
        ? { id: `x${index}`, type: "url", title: extra.title.trim(), url: extra.url.trim() }
        : { id: `x${index}`, type: "postback", title: extra.title.trim(), next: `team${index}` },
    )
  })

  const nodes: GraphNode[] = [
    {
      id: "open",
      type: "send_message",
      private_reply: true,
      text: w.opening.text.trim(),
      ...(buttons.length ? { buttons } : {}),
      step: "dm_sent",
    },
  ]

  // Each "call the team" button sends its own reply and then hands the conversation over.
  extras.forEach((extra, index) => {
    if (extra.kind === "team") nodes.push({ id: `team${index}`, type: "send_message", text: extra.reply.trim(), handoff: true })
  })

  if (w.askFollow.on) {
    nodes.push(
      { id: "check", type: "check_follow", yes: afterFollow, no: "ask" },
      {
        id: "ask",
        type: "send_message",
        text: w.askFollow.text.trim(),
        buttons: [
          { id: "profile", type: "profile", title: t.wizard.goToProfile },
          { id: "done", type: "postback", title: w.askFollow.button.trim(), next: "check" },
        ],
        // 0 = no limit: the link must not reach someone who does not follow.
        ...(w.askFollow.maxAsks > 0 ? { max_loops: w.askFollow.maxAsks, on_max: afterFollow } : {}),
        step: "follow_asked",
      },
    )
  }

  if (askDataOn(w)) {
    nodes.push({
      id: "data",
      type: "collect",
      text: w.askData!.text.trim(),
      fields: LEAD_FIELDS.filter((field) => w.askData!.fields.includes(field)),
      retry_text: t.wizard.askDataRetry,
      labels: { name: t.wizard.leadName, phone: t.wizard.leadPhone, email: t.wizard.leadEmail },
      max_asks: LEAD_MAX_ASKS,
      next: afterLink,
    })
  }

  if (linkOn(w)) {
    const links = w.link.links
      .slice(0, 3)
      .map((link, index) => ({ id: `l${index}`, type: "url" as const, title: link.title.trim(), url: link.url.trim() }))
    nodes.push({ id: "link", type: "send_message", text: w.link.text.trim(), ...(links.length ? { buttons: links } : {}), step: "link_sent" })
  }

  return {
    graph: { start: "open", nodes },
    trigger: {
      post_scope: w.scope,
      media_ids: w.scope === "specific" ? [...new Set(w.posts.map((post) => post.id))] : [],
      keywords_include: w.match === "words" ? keywordList(w.include) : [],
      keywords_exclude: keywordList(w.exclude),
      match: w.match === "words" ? "contains" : "any",
      public_replies: w.publicReplies.on ? w.publicReplies.texts.map((text) => text.trim()).filter(Boolean) : [],
    },
  }
}

/** Rebuilds the wizard state from a saved graph and trigger. */
export function wizardFromGraph(
  base: { name: string; accountId: string },
  graph: Graph | null,
  trigger: {
    post_scope: string | null
    media_ids: string[] | null
    keywords_include: string[] | null
    keywords_exclude: string[] | null
    public_replies: string[] | null
  } | null,
): Wizard {
  const wizard = defaultWizard(base.accountId)
  wizard.name = base.name

  const sendNode = (id: string) => graph?.nodes.find((node) => node.id === id) as SendMessageNode | undefined

  const open = sendNode("open")
  if (open) {
    const main = open.buttons?.find((button) => button.id === "yes")
    const extra = (open.buttons ?? []).flatMap<ExtraButton>((button) => {
      if (button.id === "yes") return []
      if (button.type === "url") return [{ title: button.title, kind: "url" as const, url: button.url, reply: "" }]
      if (button.type === "postback") {
        return [{ title: button.title, kind: "team" as const, url: "https://", reply: sendNode(button.next ?? "")?.text ?? "" }]
      }
      return []
    })
    wizard.opening = {
      text: open.text,
      button: main?.title ?? open.buttons?.find((button) => button.type === "postback" && !button.id.startsWith("x"))?.title ?? wizard.opening.button,
      extra,
    }
  }

  const ask = sendNode("ask")
  wizard.askFollow = ask
    ? {
        on: true,
        text: ask.text,
        button: ask.buttons?.find((button) => button.type === "postback")?.title ?? wizard.askFollow.button,
        maxAsks: ask.max_loops ?? 0,
      }
    : { ...wizard.askFollow, on: false }

  const data = graph?.nodes.find((node) => node.id === "data")
  wizard.askData = data?.type === "collect" ? { on: true, text: data.text, fields: data.fields } : { ...wizard.askData!, on: false }

  const link = sendNode("link")
  if (!link && graph) wizard.link = { ...wizard.link, on: false }
  if (link) {
    wizard.link = {
      on: true,
      text: link.text,
      links: (link.buttons ?? []).flatMap((button) => (button.type === "url" ? [{ title: button.title, url: button.url }] : [])),
    }
  }

  if (trigger) {
    wizard.scope = (trigger.post_scope as Wizard["scope"]) ?? "any"
    wizard.posts = (trigger.media_ids ?? []).map((id) => ({ id }))
    wizard.include = trigger.keywords_include ?? []
    wizard.exclude = trigger.keywords_exclude ?? []
    wizard.match = wizard.include.length ? "words" : "any"
    wizard.publicReplies = trigger.public_replies?.length ? { on: true, texts: trigger.public_replies } : { ...wizard.publicReplies, on: false }
  }

  return wizard
}
