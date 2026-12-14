import { describe, expect, it } from "vitest"
import {
  RESPOSTAS_VAZIAS,
  ideiaDoAssistente,
  podeSeguir,
  type Frases,
} from "./assistente"

const frases: Frases = {
  objetivo: {
    vender: "Post para vender:",
    novidade: "Post para apresentar uma novidade:",
    lembrar: "Post para lembrar que existimos:",
    ensinar: "Post para ensinar:",
  },
  tom: { marca: "", direto: "Fale direto, sem rodeio.", caloroso: "Fale com calor, como um vizinho." },
  vazio: "Uma peça para o seu público.",
}

describe("assistente da peça", () => {
  it("monta a ideia com objetivo, assunto, oferta e tom, nesta ordem", () => {
    const ideia = ideiaDoAssistente(
      { objetivo: "vender", assunto: "pão de mel de sexta", oferta: "R$ 9,90 até domingo", tom: "direto" },
      frases,
    )
    expect(ideia).toBe("Post para vender: pão de mel de sexta. R$ 9,90 até domingo. Fale direto, sem rodeio.")
  })

  it("não acrescenta frase quando o tom é o da marca", () => {
    const ideia = ideiaDoAssistente(
      { objetivo: "ensinar", assunto: "como conservar pão", oferta: "", tom: "marca" },
      frases,
    )
    expect(ideia).toBe("Post para ensinar: como conservar pão.")
  })

  it("cai na frase padrão quando não há resposta nenhuma", () => {
    expect(ideiaDoAssistente(RESPOSTAS_VAZIAS, frases)).toBe("Uma peça para o seu público.")
  })

  it("colapsa espaços e corta em 240 caracteres", () => {
    const ideia = ideiaDoAssistente(
      { objetivo: "vender", assunto: "  pão   quente\nhoje  ", oferta: "x".repeat(200), tom: "direto" },
      frases,
    )
    expect(ideia).toContain("pão quente hoje")
    expect(ideia).not.toContain("\n")
    expect(ideia.length).toBeLessThanOrEqual(240)
  })

  it("só libera quando há objetivo, assunto com 3 letras e tom", () => {
    expect(podeSeguir(RESPOSTAS_VAZIAS)).toBe(false)
    expect(podeSeguir({ objetivo: "vender", assunto: "pã", oferta: "", tom: "direto" })).toBe(false)
    expect(podeSeguir({ objetivo: "vender", assunto: "pão", oferta: "", tom: "direto" })).toBe(true)
    expect(podeSeguir({ objetivo: "vender", assunto: " pão ", oferta: "", tom: "" })).toBe(false)
  })
})
