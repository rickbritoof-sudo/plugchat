import { createElement, Fragment } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { getMessages } from "./index"
import { defineMessages } from "./define"
import { rich } from "./rich"

describe("message registry", () => {
  it("returns the same object for the same language", () => {
    expect(getMessages("en")).toBe(getMessages("en"))
    expect(getMessages("pt")).toBe(getMessages("pt"))
  })

  it("has every namespace in every language", () => {
    for (const locale of ["en", "es", "pt"] as const) {
      const messages = getMessages(locale)
      for (const namespace of ["common", "settings", "home", "automations", "inbox", "auth", "ui", "ai"]) {
        expect(messages[namespace as keyof typeof messages]).toBeTruthy()
      }
    }
  })

  it("keeps the three translations of a group together", () => {
    const group = { es: { hello: "Hola" }, en: { hello: "Hello" }, pt: { hello: "Olá" } }
    expect(defineMessages(group)).toBe(group)
  })
})

describe("rich text", () => {
  const html = (text: string, tags: Parameters<typeof rich>[1]) =>
    renderToStaticMarkup(createElement(Fragment, null, rich(text, tags)))

  it("renders a known tag", () => {
    expect(html("Clique em <b>Salvar</b> agora", { b: (c) => createElement("strong", null, c) })).toBe("Clique em <strong>Salvar</strong> agora")
  })

  it("renders several tags in order", () => {
    expect(
      html("<b>Um</b> e <i>dois</i>", {
        b: (c) => createElement("b", null, c),
        i: (c) => createElement("i", null, c),
      }),
    ).toBe("<b>Um</b> e <i>dois</i>")
  })

  it("shows the inner text when there is no renderer", () => {
    expect(html("Veja <x>isso</x>", {})).toBe("Veja isso")
  })

  it("leaves text without tags untouched", () => {
    expect(html("texto puro", {})).toBe("texto puro")
    expect(html("", {})).toBe("")
  })
})
