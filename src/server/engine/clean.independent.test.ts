// Comportamento do normalizador, escrito a partir do contrato observado: o que entra
// pela API ou pelo editor tem que sair com tamanho limitado, tipo conhecido e sem
// campos inventados. Não depende de detalhes internos da implementação.

import { describe, expect, it } from "vitest"
import { cleanGraph, MAX_NODES } from "./clean"

const node = (over: Record<string, unknown>) => ({ id: "n1", type: "send_message", text: "oi", ...over })

describe("cleanGraph", () => {
  it("keeps a valid graph and preserves the declared start", () => {
    const g = cleanGraph({
      start: "open",
      nodes: [node({ id: "open", next: "end" })],
    })
    expect(g).toEqual({
      start: "open",
      nodes: [{ id: "open", type: "send_message", text: "oi", next: "end" }],
    })
  })

  it("rejects a graph with no nodes or no start", () => {
    expect(cleanGraph({ start: "a", nodes: [] })).toBeNull()
    expect(cleanGraph({ start: "", nodes: [node({})] })).toBeNull()
    expect(cleanGraph(null)).toBeNull()
    expect(cleanGraph({ start: "a", nodes: "nope" })).toBeNull()
  })

  it("drops fields the engine does not know", () => {
    const g = cleanGraph({ start: "a", nodes: [node({ id: "a", color: "red", ai: true })] })!
    expect(g.nodes[0]).not.toHaveProperty("color")
    expect(g.nodes[0]).not.toHaveProperty("ai")
  })

  it("refuses a node whose id is empty after cleaning", () => {
    expect(cleanGraph({ start: "a", nodes: [node({ id: "///" })] })).toBeNull()
  })

  it("sanitizes node identifiers but leaves the start reference as written", () => {
    const g = cleanGraph({ start: "a b!", nodes: [node({ id: "op en!", next: "end" })] })!
    expect(g.start).toBe("a b!")
    expect(g.nodes[0].id).toBe("open")
  })

  it("refuses an unknown node type instead of guessing", () => {
    expect(cleanGraph({ start: "a", nodes: [{ id: "a", type: "rm_rf" }] })).toBeNull()
  })

  it("caps the number of nodes", () => {
    const nodes = Array.from({ length: MAX_NODES + 5 }, (_, i) => node({ id: `n${i}`, text: "x" }))
    const g = cleanGraph({ start: "n0", nodes })!
    expect(g.nodes).toHaveLength(MAX_NODES)
  })

  it("normalizes buttons: postback keeps next, url keeps url, unknown becomes postback", () => {
    const g = cleanGraph({
      start: "a",
      nodes: [
        node({
          id: "a",
          buttons: [
            { id: "go", type: "postback", title: "Go", next: "b" },
            { id: "site", type: "url", title: "Site", url: "https://example.com" },
            { id: "x", type: "weird", title: "X" },
          ],
        }),
      ],
    })!
    const buttons = (g.nodes[0] as { buttons: { id: string; type: string; url?: string; next?: string }[] }).buttons
    expect(buttons.map((b) => b.type)).toEqual(["postback", "url", "postback"])
    expect(buttons[1].url).toBe("https://example.com")
    expect(buttons[0].next).toBe("b")
    expect(buttons[2].next).toBeUndefined()
  })

  it("drops buttons without an id", () => {
    const g = cleanGraph({ start: "a", nodes: [node({ id: "a", buttons: [{ title: "no id" }] })] })!
    expect(g.nodes[0]).not.toHaveProperty("buttons")
  })

  it("clamps the loop limit and defaults it to 1", () => {
    const high = cleanGraph({ start: "a", nodes: [node({ id: "a", max_loops: 99 })] })! as { nodes: { max_loops: number }[] }
    expect(high.nodes[0].max_loops).toBe(10)
    const low = cleanGraph({ start: "a", nodes: [node({ id: "a", max_loops: 0 })] })!
    expect(low.nodes[0]).not.toHaveProperty("max_loops")
    const odd = cleanGraph({ start: "a", nodes: [node({ id: "a", max_loops: "abc" })] })! as { nodes: { max_loops: number }[] }
    expect(odd.nodes[0].max_loops).toBe(1)
  })

  it("keeps only known funnel steps", () => {
    const ok = cleanGraph({ start: "a", nodes: [node({ id: "a", step: "link_sent" })] })!
    expect((ok.nodes[0] as { step?: string }).step).toBe("link_sent")
    const bad = cleanGraph({ start: "a", nodes: [node({ id: "a", step: "paid" })] })!
    expect(bad.nodes[0]).not.toHaveProperty("step")
  })

  it("collect: defaults the ask count, keeps extras and consent only when filled", () => {
    const g = cleanGraph({
      start: "c",
      nodes: [
        {
          id: "c",
          type: "collect",
          text: "Seu nome?",
          fields: ["name", "phone", "not_a_field"],
          retry_text: "Falta {missing}",
          labels: { name: "Nome", phone: "Telefone", email: "E-mail" },
          extras: [{ field: "cidade", ask: "Cidade?" }],
          email_consent: { ask: "" },
          next: "end",
        },
      ],
    })!
    const c = g.nodes[0] as Record<string, unknown>
    expect(c.max_asks).toBe(3)
    expect(c.fields).toEqual(["name", "phone"])
    expect(c.extras).toEqual([{ field: "cidade", ask: "Cidade?" }])
    expect(c).not.toHaveProperty("email_consent")
  })

  it("collect: consent defaults to Portuguese labels when only the question exists", () => {
    const g = cleanGraph({
      start: "c",
      nodes: [
        {
          id: "c",
          type: "collect",
          text: "x",
          fields: ["email"],
          retry_text: "y",
          labels: {},
          email_consent: { ask: "Quer receber e-mails?" },
          next: "end",
        },
      ],
    })!
    expect((g.nodes[0] as { email_consent: unknown }).email_consent).toEqual({
      ask: "Quer receber e-mails?",
      yes: "Sim",
      no: "Não",
    })
  })

  it("actions: keeps known kinds in order and caps the list", () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ kind: "add_tag", tag: `t${i}` }))
    const g = cleanGraph({ start: "a", nodes: [{ id: "a", type: "actions", items, next: "end" }] })!
    const kept = g.nodes[0] as { items: { kind: string }[] }
    expect(kept.items).toHaveLength(8)
    expect(kept.items.every((i) => i.kind === "add_tag")).toBe(true)
  })

  it("actions: drops unknown kinds and strips field names", () => {
    const g = cleanGraph({
      start: "a",
      nodes: [
        {
          id: "a",
          type: "actions",
          items: [
            { kind: "add_tag", tag: "vip" },
            { kind: "explode" },
            { kind: "set_field", field: "cpf/numero", value: "123" },
          ],
          next: "end",
        },
      ],
    })!
    const kept = g.nodes[0] as { items: { kind: string; field?: string }[] }
    expect(kept.items.map((i) => i.kind)).toEqual(["add_tag", "set_field"])
    expect(kept.items[1].field).toBe("cpfnumero")
  })

  it("condition: falls back to has_field/phone and filters unknown origins", () => {
    const g = cleanGraph({
      start: "a",
      nodes: [
        { id: "a", type: "condition", condition: { kind: "nope" }, yes: "b", no: "c" },
        { id: "b", type: "condition", condition: { kind: "origin", channels: ["whatsapp", "carrier_pigeon"] }, yes: "end", no: "end" },
      ],
    })!
    expect((g.nodes[0] as { condition: unknown }).condition).toEqual({ kind: "has_field", field: "phone" })
    expect((g.nodes[1] as { condition: { channels: string[] } }).condition.channels).toEqual(["whatsapp"])
  })

  it("cuts texts to the limit and keeps positions when they are finite", () => {
    const long = "a".repeat(5000)
    const g = cleanGraph({ start: "a", nodes: [node({ id: "a", text: long, pos: { x: 10.4, y: -2.6 } })] })!
    expect((g.nodes[0] as { text: string }).text.length).toBeLessThan(long.length)
    expect(g.nodes[0].pos).toEqual({ x: 10, y: -3 })
    const noPos = cleanGraph({ start: "a", nodes: [node({ id: "a", pos: { x: "1", y: 2 } })] })!
    expect(noPos.nodes[0].pos).toBeUndefined()
  })
})
