// Contrato observável das peças puras do motor, escrito a partir de ENGINE-SPEC.md.
// Não importa detalhes internos: só o que entra, o que sai e o que nunca pode acontecer.

import { describe, expect, it } from "vitest"
import { defaultWizard } from "@/lib/wizard"
import { isSkip, parseAnswer } from "./answer"
import { compileWizard, wizardFromGraph } from "./compile"
import { commentToDmGraph, findNode, nextAfterTap, parseInputPayload, parsePayload, payloadFor, toIgMessage, waitsForTap } from "./graph"
import { toIngestItems } from "./ingest"
import { parseLead } from "./lead"
import { hasErrors, validateGraph } from "./validate"

const RUN = "11111111-1111-1111-1111-111111111111"

describe("graph payloads", () => {
  it("round-trips a run id and a button id, and rejects malformed payloads", () => {
    expect(parsePayload(payloadFor(RUN, "yes"))).toEqual({ runId: RUN, buttonId: "yes" })
    expect(parsePayload("r:not-a-uuid:yes")).toBeNull()
    expect(parsePayload("x:123:yes")).toBeNull()
    expect(parsePayload(undefined)).toBeNull()
  })

  it("reads a collect answer payload separately from a normal tap", () => {
    expect(parseInputPayload(`c:${RUN}:o1`)).toEqual({ runId: RUN })
    expect(parseInputPayload(`r:${RUN}:o1`)).toBeNull()
    expect(parsePayload(`c:${RUN}:o1`)).toBeNull()
  })

  it("only waits for a tap when there is a postback button or a quick reply", () => {
    expect(waitsForTap({ id: "a", type: "send_message", text: "x" })).toBe(false)
    expect(waitsForTap({ id: "a", type: "send_message", text: "x", buttons: [{ id: "u", type: "url", title: "U", url: "https://x" }] })).toBe(false)
    expect(waitsForTap({ id: "a", type: "send_message", text: "x", quick_replies: [{ id: "q", title: "Q" }] })).toBe(true)
  })

  it("finds the next node of a button or quick reply, and reports an unknown id", () => {
    const node = {
      id: "a",
      type: "send_message" as const,
      text: "x",
      buttons: [{ id: "b", type: "postback" as const, title: "B", next: "c" }],
      quick_replies: [{ id: "q", title: "Q", next: "d" }],
    }
    expect(nextAfterTap(node, "b")).toEqual({ found: true, next: "c" })
    expect(nextAfterTap(node, "q")).toEqual({ found: true, next: "d" })
    expect(nextAfterTap(node, "zz")).toEqual({ found: false })
  })

  it("translates buttons, quick replies and plain text to Instagram messages", () => {
    const buttons = toIgMessage(
      {
        id: "a",
        type: "send_message",
        text: "Escolha",
        buttons: [
          { id: "go", type: "postback", title: "Ir", next: "b" },
          { id: "site", type: "url", title: "Site", url: "https://x.com" },
          { id: "profile", type: "profile", title: "Perfil" },
        ],
      },
      RUN,
      "conta",
    )
    expect("attachment" in buttons && buttons.attachment.payload.buttons.map((b) => b.type)).toEqual(["postback", "web_url", "web_url"])
    expect("attachment" in buttons && buttons.attachment.payload.buttons[2]).toMatchObject({ url: "https://www.instagram.com/conta" })

    const quick = toIgMessage({ id: "a", type: "send_message", text: "Q", quick_replies: [{ id: "q", title: "Q" }], input: true }, RUN, "conta")
    expect("quick_replies" in quick && quick.quick_replies?.[0].payload).toBe(`c:${RUN}:q`)

    expect(toIgMessage({ id: "a", type: "send_message", text: "Oi" }, RUN, "conta")).toEqual({ text: "Oi" })
  })

  it("builds the classic flow with three asks by default and no limit when asked for zero", () => {
    const build = (maxFollowAsks?: number) =>
      commentToDmGraph({
        opening: "Oi",
        openingButton: "Sim",
        followPrompt: "Segue?",
        followedButton: "Já sigo",
        linkText: "Link",
        links: [
          { title: "A", url: "https://a" },
          { title: "B", url: "https://b" },
          { title: "C", url: "https://c" },
          { title: "D", url: "https://d" },
        ],
        maxFollowAsks,
      })

    const base = build()
    expect(base.nodes.map((node) => node.id)).toEqual(["open", "check", "ask", "link"])
    expect(findNode(base, "ask")).toMatchObject({ max_loops: 3, on_max: "link" })
    expect((findNode(base, "link") as { buttons: unknown[] }).buttons).toHaveLength(3)
    expect(findNode(build(0), "ask")).not.toHaveProperty("max_loops")
  })
})

describe("validateGraph", () => {
  const base = () =>
    commentToDmGraph({
      opening: "Oi",
      openingButton: "Sim",
      followPrompt: "Segue?",
      followedButton: "Já sigo",
      linkText: "Link",
      links: [{ title: "A", url: "https://a" }],
    })

  it("accepts the standard flow and rejects a target that does not exist", () => {
    expect(hasErrors(validateGraph(base()))).toBe(false)
    const broken = base()
    broken.nodes.push({ id: "x", type: "send_message", text: "x", next: "ghost" })
    expect(validateGraph(broken).some((issue) => issue.code === "missing_target" && issue.detail === "ghost")).toBe(true)
  })

  it("blocks a cycle made only of steps that never wait", () => {
    const graph = {
      start: "a",
      nodes: [
        { id: "a", type: "condition" as const, condition: { kind: "has_field" as const, field: "phone" as const }, yes: "b", no: "b" },
        { id: "b", type: "actions" as const, items: [{ kind: "add_tag" as const, tag: "x" }], next: "a" },
      ],
    }
    expect(validateGraph(graph).some((issue) => issue.code === "loop_without_wait")).toBe(true)
  })

  it("warns about an unreachable node without blocking the automation", () => {
    const graph = base()
    graph.nodes.push({ id: "lost", type: "send_message", text: "x" })
    const issues = validateGraph(graph)
    expect(issues.find((issue) => issue.code === "unreachable")?.level).toBe("warning")
    expect(hasErrors(issues)).toBe(false)
  })

  it("requires a start, text, a valid condition and a valid action", () => {
    const noStart = base()
    noStart.start = "nope"
    expect(validateGraph(noStart).some((issue) => issue.code === "no_start")).toBe(true)

    const emptyText = base()
    ;(emptyText.nodes[0] as { text: string }).text = " "
    expect(validateGraph(emptyText).some((issue) => issue.code === "empty_text")).toBe(true)

    const bad = base()
    bad.nodes.push({ id: "c", type: "condition", condition: { kind: "has_tag", tag: " " }, yes: "link", no: "ask" })
    bad.nodes.push({ id: "act", type: "actions", items: [{ kind: "add_tag", tag: " " }], next: "end" })
    const codes = validateGraph(bad).map((issue) => issue.code)
    expect(codes).toContain("bad_condition")
    expect(codes).toContain("bad_action")
  })
})

describe("toIngestItems", () => {
  it("turns an Instagram comment into one dedupe key", () => {
    const items = toIngestItems({
      entry: [{ id: "ig1", changes: [{ field: "comments", value: { id: "c1", text: "oi", from: { id: "u1" }, media: { id: "m1" } } }] }],
    })
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ dedupe_key: "comment:c1", ig_user_id: "ig1", field: "comments" })
  })

  it("converts a Page feed comment to the same shape as an Instagram comment", () => {
    const [item] = toIngestItems({
      entry: [
        {
          id: "page1",
          changes: [
            {
              field: "feed",
              value: { item: "comment", verb: "add", comment_id: "c9", post_id: "p9", message: "quero", from: { id: "u9", name: "Ana" } },
            },
          ],
        },
      ],
    })
    expect(item.dedupe_key).toBe("comment:c9")
    expect(item.field).toBe("comments")
    expect(item.payload).toMatchObject({ id: "c9", text: "quero", from: { id: "u9", username: "Ana" }, media: { id: "p9" } })
  })

  it("separates echoes, postbacks and messages, and ignores read receipts", () => {
    const items = toIngestItems({
      entry: [
        {
          id: "ig1",
          messaging: [
            { sender: { id: "u1" }, message: { mid: "e1", is_echo: true } },
            { sender: { id: "u1" }, timestamp: 5, postback: { payload: "r:1:2" } },
            { sender: { id: "u1" }, message: { mid: "m1" } },
            { sender: { id: "u1" }, read: {} },
          ],
        },
      ],
    })
    expect(items.map((item) => item.field)).toEqual(["echo", "messaging_postbacks", "messages"])
    expect(items[0].dedupe_key).toBe("echo:e1")
    expect(items[1].dedupe_key).toBe("postback:u1:5:r:1:2")
    expect(items[2].dedupe_key).toBe("mid:m1")
  })
})

describe("lead and answer", () => {
  it("finds the data in free text and ignores the words around it", () => {
    expect(parseLead("Maria Souza 11 98765-4321 maria@exemplo.com", ["name", "phone", "email"])).toEqual({
      name: "Maria Souza",
      phone: "11987654321",
      email: "maria@exemplo.com",
    })
    expect(parseLead("oi, meu nome é João e meu whats é +55 (11) 91234-5678", ["name", "phone"])).toEqual({
      name: "João",
      phone: "+5511912345678",
    })
    expect(parseLead("não quero passar isso agora não, obrigado mesmo", ["name"])).toEqual({})
  })

  it("checks the field type and cuts text to the limit", () => {
    expect(parseAnswer({ type: "email" }, "Ana@Mail.com")).toBe("ana@mail.com")
    expect(parseAnswer({ type: "email" }, "ana@")).toBeNull()
    expect(parseAnswer({ type: "number" }, "12,5")).toBe("12,5")
    expect(parseAnswer({ type: "number" }, "doze")).toBeNull()
    expect(parseAnswer({ type: "phone" }, "+55 (11) 98888-7777")).toBe("+5511988887777")
    expect(parseAnswer({ type: "boolean" }, "Não")).toBe("Não")
    expect(parseAnswer({ type: "url" }, "x")).toBeNull()
    expect(parseAnswer({ type: "text" }, "a".repeat(300))).toHaveLength(200)
    expect(isSkip("skip", undefined)).toBe(true)
    expect(isSkip("Guarulhos", "Pular")).toBe(false)
  })
})

describe("compileWizard", () => {
  it("puts the collect step between the button and the material and reopens in the wizard", () => {
    const wizard = {
      ...defaultWizard("acc", "pt"),
      name: "Guia",
      askFollow: { ...defaultWizard("acc").askFollow, on: false },
      askData: { on: true, text: "Seu nome?", fields: ["name" as const, "phone" as const] },
      link: { text: "Aqui", links: [{ title: "Abrir", url: "https://example.com" }] },
    }
    const { graph, trigger } = compileWizard(wizard, "pt")
    expect(graph.nodes.map((node) => node.id)).toEqual(["open", "data", "link"])
    expect(findNode(graph, "data")).toMatchObject({ type: "collect", fields: ["name", "phone"], next: "link" })

    const reopened = wizardFromGraph({ name: "Guia", accountId: "acc" }, graph, trigger)
    expect(reopened.askData).toMatchObject({ on: true, fields: ["name", "phone"] })
    expect(reopened.link.links).toEqual([{ title: "Abrir", url: "https://example.com" }])
  })
})
