import { describe, expect, it } from "vitest"
import {
  DEFAULT_LOCALE,
  fmt,
  intlLocale,
  isLocale,
  LOCALE_COOKIE,
  localeFromAcceptLanguage,
  pickLocale,
  plural,
  quote,
} from "./locale"

describe("supported languages", () => {
  it("knows exactly the three dashboard languages", () => {
    expect(isLocale("en")).toBe(true)
    expect(isLocale("es")).toBe(true)
    expect(isLocale("pt")).toBe(true)
    expect(isLocale("fr")).toBe(false)
    expect(isLocale(null)).toBe(false)
    expect(isLocale(undefined)).toBe(false)
  })

  it("keeps its own cookie name", () => {
    expect(LOCALE_COOKIE).toBe("plugchat_lang")
    expect(DEFAULT_LOCALE).toBe("en")
  })
})

describe("Accept-Language", () => {
  it("takes the best supported language", () => {
    expect(localeFromAcceptLanguage("es-AR,es;q=0.9,en;q=0.8")).toBe("es")
    expect(localeFromAcceptLanguage("pt-BR,pt;q=0.9,en;q=0.8")).toBe("pt")
    expect(localeFromAcceptLanguage("en-US,en;q=0.9")).toBe("en")
  })

  it("falls back when no offered language is supported", () => {
    expect(localeFromAcceptLanguage("fr-FR,fr;q=0.9")).toBe(DEFAULT_LOCALE)
    expect(localeFromAcceptLanguage("*")).toBe(DEFAULT_LOCALE)
    expect(localeFromAcceptLanguage(null)).toBe(DEFAULT_LOCALE)
    expect(localeFromAcceptLanguage("")).toBe(DEFAULT_LOCALE)
  })

  it("respects the q weights", () => {
    expect(localeFromAcceptLanguage("pt;q=0.5,en;q=0.9")).toBe("en")
    expect(localeFromAcceptLanguage("pt;q=abc,en;q=0.4")).toBe("en")
  })

  it("drops languages marked q=0", () => {
    expect(localeFromAcceptLanguage("es;q=0,en;q=0.3")).toBe("en")
    expect(localeFromAcceptLanguage("es;q=0")).toBe(DEFAULT_LOCALE)
  })

  it("keeps the order when the weights are equal", () => {
    expect(localeFromAcceptLanguage("en,es")).toBe("en")
    expect(localeFromAcceptLanguage("es,en")).toBe("es")
  })
})

describe("request language", () => {
  it("prefers the saved cookie over the browser", () => {
    expect(pickLocale("pt", "en-US,en;q=0.9")).toBe("pt")
  })

  it("ignores an unknown cookie and listens to the browser", () => {
    expect(pickLocale("fr", "es-AR")).toBe("es")
    expect(pickLocale(undefined, "pt-BR")).toBe("pt")
    expect(pickLocale(undefined, undefined)).toBe(DEFAULT_LOCALE)
  })
})

describe("text helpers", () => {
  it("fills only the placeholders that exist", () => {
    expect(fmt("Oi {nome}, você tem {n} mensagens", { nome: "Ana", n: 3 })).toBe("Oi Ana, você tem 3 mensagens")
    expect(fmt("Oi {nome}", {})).toBe("Oi {nome}")
    expect(fmt("sem marcador", { nome: "Ana" })).toBe("sem marcador")
  })

  it("picks singular and plural and can override n", () => {
    expect(plural(1, "1 post", "{n} posts")).toBe("1 post")
    expect(plural(4, "1 post", "{n} posts")).toBe("4 posts")
    expect(plural(1, "1 post", "{n} posts", { n: 7 })).toBe("1 post")
    expect(plural(2, "{n} dia", "{n} dias", { n: 9 })).toBe("9 dias")
  })

  it("quotes the way each language writes", () => {
    expect(quote("es", "link")).toBe("«link»")
    expect(quote("en", "link")).toBe("“link”")
    expect(quote("pt", "link")).toBe("“link”")
  })

  it("maps to the right Intl tag", () => {
    expect(intlLocale("es")).toBe("es-AR")
    expect(intlLocale("pt")).toBe("pt-BR")
    expect(intlLocale("en")).toBe("en-US")
  })
})
