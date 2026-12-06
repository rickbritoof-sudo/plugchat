import { describe, expect, it } from "vitest"
import { isValidUrl, LIMITS, messageIssues, type Message, type MessageButton } from "./message"
import { getMessages } from "./i18n"
import { fmt } from "./i18n/locale"

const ui = getMessages("es").ui

function message(overrides: Partial<Message> = {}): Message {
  return { text: "Olá", privateReply: false, buttons: [], quickReplies: [], ...overrides }
}

function postback(title = "Quero"): MessageButton {
  return { id: "b1", type: "postback", title }
}

function link(url: string, title = "Site"): MessageButton {
  return { id: "b1", type: "url", title, url, track: true }
}

describe("URL validation", () => {
  it("accepts http and https only", () => {
    expect(isValidUrl("https://exemplo.com")).toBe(true)
    expect(isValidUrl("http://exemplo.com/path?x=1")).toBe(true)
    expect(isValidUrl("javascript:alert(1)")).toBe(false)
    expect(isValidUrl("ftp://exemplo.com")).toBe(false)
    expect(isValidUrl("exemplo.com")).toBe(false)
    expect(isValidUrl("")).toBe(false)
  })
})

describe("message issues", () => {
  it("accepts a complete first message with a way out", () => {
    const result = messageIssues(message({ buttons: [postback()] }), { isFirst: true })
    expect(result).toEqual({ errors: [], warnings: [] })
  })

  it("requires text", () => {
    expect(messageIssues(message({ text: "   " }), { isFirst: false }).errors).toEqual([ui.errEmpty])
  })

  it("blocks text over the Instagram limit", () => {
    const result = messageIssues(message({ text: "a".repeat(LIMITS.text + 1) }), { isFirst: false })
    expect(result.errors).toEqual([fmt(ui.errTooLong, { n: LIMITS.text })])
  })

  it("blocks more buttons than Instagram accepts", () => {
    const buttons = Array.from({ length: LIMITS.buttons + 1 }, (_, i) => postback(`Opção ${i}`))
    expect(messageIssues(message({ buttons }), { isFirst: false }).errors).toEqual([fmt(ui.errMaxButtons, { n: LIMITS.buttons })])
  })

  it("blocks a button without a title", () => {
    expect(messageIssues(message({ buttons: [postback("  ")] }), { isFirst: false }).errors).toEqual([ui.errButtonEmpty])
  })

  it("warns when a title will be cut", () => {
    const title = "t".repeat(LIMITS.buttonTitle + 1)
    expect(messageIssues(message({ buttons: [postback(title)] }), { isFirst: false }).warnings).toEqual([fmt(ui.warnCut, { title })])
  })

  it("blocks a button with an invalid link", () => {
    expect(messageIssues(message({ buttons: [link("exemplo.com", "Site")] }), { isFirst: false }).errors).toEqual([
      fmt(ui.errBadUrl, { title: "Site" }),
    ])
  })

  it("uses the generic link label when the button has no title", () => {
    expect(messageIssues(message({ buttons: [link("exemplo.com", "")] }), { isFirst: false }).errors).toEqual([
      ui.errButtonEmpty,
      fmt(ui.errBadUrl, { title: ui.typeLink }),
    ])
  })

  it("accepts a valid link", () => {
    expect(messageIssues(message({ buttons: [link("https://exemplo.com")] }), { isFirst: false })).toEqual({ errors: [], warnings: [] })
  })

  it("warns when the first message has no button or quick reply", () => {
    expect(messageIssues(message(), { isFirst: true }).warnings).toEqual([ui.warnNoReply])
    expect(messageIssues(message(), { isFirst: false }).warnings).toEqual([])
  })

  it("does not warn when there is a quick reply", () => {
    const msg = message({ quickReplies: [{ id: "q1", title: "Sim" }] })
    expect(messageIssues(msg, { isFirst: true }).warnings).toEqual([])
  })

  it("keeps the order of the problems", () => {
    const msg = message({ text: "", buttons: [link("exemplo.com", ""), postback("")] })
    const result = messageIssues(msg, { isFirst: true })
    expect(result.errors).toEqual([ui.errEmpty, ui.errButtonEmpty, fmt(ui.errBadUrl, { title: ui.typeLink }), ui.errButtonEmpty])
    expect(result.warnings).toEqual([])
  })
})
