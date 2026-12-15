import { describe, expect, it } from "vitest"
import { FORMATOS, geraImagem } from "@/lib/brand-contract"
import {
  BRIEFING_CURTO, MAX_SLIDES_CRIACAO, PRESETS_CRIACAO, criarInicial, estagiosDoJob, limitesDeSlides,
  montarBriefing, presetPorId, type JobParaEtapas,
} from "./criacao"

const job = (over: Partial<JobParaEtapas> = {}): JobParaEtapas => ({
  mode: "editavel",
  status: "copy",
  copy: null,
  doc: {
    fases: { plano: { status: "pendente" }, slides: { status: "pendente" } },
    slides: [{ status: "pendente" }, { status: "pendente" }],
  },
  ...over,
})

describe("tela de cria\u00e7\u00e3o: presets, URL e etapas", () => {
  it("os seis presets usam formatos que geram imagem e cabem no teto", () => {
    expect(PRESETS_CRIACAO).toHaveLength(6)
    expect(new Set(PRESETS_CRIACAO.map((p) => p.id)).size).toBe(6)
    for (const p of PRESETS_CRIACAO) {
      const f = FORMATOS[p.formato]
      expect(f, p.id).toBeTruthy()
      expect(geraImagem(f), p.id).toBe(true)
      expect(p.slides).toBeLessThanOrEqual(MAX_SLIDES_CRIACAO)
    }
    expect(presetPorId("carrossel")?.slides).toBe(4)
    expect(presetPorId("nada")).toBeNull()
  })

  it("limites de slides: 4:5, 1:1 e stories-carrossel aceitam v\u00e1rios; 9:16 \u00fanico e 16:9 s\u00e3o uma pe\u00e7a", () => {
    expect(limitesDeSlides("feed-4x5")).toEqual({ permite: true, max: 10 })
    expect(limitesDeSlides("feed-1x1")).toEqual({ permite: true, max: 10 })
    expect(limitesDeSlides("stories-carrossel")).toEqual({ permite: true, max: 10 })
    expect(limitesDeSlides("stories-unico")).toEqual({ permite: false, max: 1 })
    expect(limitesDeSlides("post-landscape")).toEqual({ permite: false, max: 1 })
    expect(limitesDeSlides("whatsapp-banner")).toEqual({ permite: false, max: 1 })
    expect(limitesDeSlides("nao-existe")).toEqual({ permite: false, max: 1 })
  })

  it("a URL aceita preset ou formato, clampeia slides e normaliza modo, qualidade e estilo", () => {
    expect(criarInicial({})).toEqual({
      preset: "post", formato: "feed-4x5", slides: 1, ideia: "", modo: "zero", qualidade: "fast", estiloId: "",
    })
    expect(criarInicial({ formato: "stories-carrossel", slides: "99" })).toMatchObject({
      preset: "stories", formato: "stories-carrossel", slides: 10,
    })
    expect(criarInicial({ formato: "carrossel", slides: "0" })).toMatchObject({ preset: "carrossel", slides: 4 })
    expect(criarInicial({ formato: "feed-4x5", slides: "3", modo: "editavel", qualidade: "pro" })).toMatchObject({
      preset: "post", formato: "feed-4x5", slides: 3, modo: "editavel", qualidade: "pro",
    })
    expect(criarInicial({ formato: "stories-unico", slides: "5" }).slides).toBe(1)
    expect(criarInicial({ formato: "post-landscape", slides: "3" }).slides).toBe(1)
    expect(criarInicial({ formato: "desconhecido", ideia: "  " + "a".repeat(700) }).formato).toBe("feed-4x5")
    expect(criarInicial({ ideia: "  p\u00e3o quente  " }).ideia).toBe("p\u00e3o quente")
    const uuid = "11111111-1111-4111-8111-111111111111"
    expect(criarInicial({ estilo: uuid }).estiloId).toBe(uuid)
    expect(criarInicial({ estilo: "nao-uuid" }).estiloId).toBe("")
    expect(BRIEFING_CURTO).toBeGreaterThan(60)
  })

  it("respostas viram briefing: s\u00f3 o que foi respondido, na ordem das perguntas, com teto", () => {
    const perguntas = [
      { id: "publico", pergunta: "Para quem \u00e9?" },
      { id: "oferta", pergunta: "Tem oferta?" },
      { id: "data", pergunta: "Quando?" },
    ]
    expect(montarBriefing(perguntas, { publico: "  turma da manh\u00e3 ", data: "   " }))
      .toEqual([{ pergunta: "Para quem \u00e9?", resposta: "turma da manh\u00e3" }])
    expect(montarBriefing(perguntas, { publico: "x".repeat(600) })[0].resposta).toHaveLength(400)
    const muitas = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, pergunta: `Pergunta ${i}` }))
    const respostas = Object.fromEntries(muitas.map((p) => [p.id, "resposta"]))
    expect(montarBriefing(muitas, respostas)).toHaveLength(5)
  })

  it("etapas do modo edit\u00e1vel: roteiro ativo, plano pronto, slides parciais, falha e pronto", () => {
    expect(estagiosDoJob(job()).map((e) => e.estado)).toEqual(["ativo", "pendente", "pendente", "pendente"])

    const planoPronto = job({
      status: "copy",
      doc: { fases: { plano: { status: "pronto" }, slides: { status: "pendente" } }, slides: [{ status: "pendente" }, { status: "pendente" }] },
    })
    expect(estagiosDoJob(planoPronto).map((e) => e.estado)).toEqual(["pronto", "ativo", "pendente", "pendente"])

    const parcial = job({
      status: "art",
      doc: { fases: { plano: { status: "pronto" }, slides: { status: "gerando" } }, slides: [{ status: "pronto" }, { status: "gerando" }] },
    })
    expect(estagiosDoJob(parcial).map((e) => e.estado)).toEqual(["pronto", "ativo", "pendente", "pendente"])

    const falhaSlide = job({
      status: "copy",
      doc: { fases: { plano: { status: "pronto" }, slides: { status: "falhou" } }, slides: [{ status: "pronto" }, { status: "falhou" }] },
    })
    expect(estagiosDoJob(falhaSlide).map((e) => e.estado)).toEqual(["pronto", "falhou", "pendente", "falhou"])

    const falhaPlano = job({
      status: "failed",
      doc: { fases: { plano: { status: "falhou" }, slides: { status: "pendente" } }, slides: [{ status: "pendente" }, { status: "pendente" }] },
    })
    expect(estagiosDoJob(falhaPlano).map((e) => e.estado)).toEqual(["falhou", "pendente", "pendente", "falhou"])

    const pronto = job({
      status: "ready",
      doc: { fases: { plano: { status: "pronto" }, slides: { status: "pronto" } }, slides: [{ status: "pronto" }, { status: "pronto" }] },
    })
    expect(estagiosDoJob(pronto).map((e) => e.estado)).toEqual(["pronto", "pronto", "pronto", "pronto"])
  })

  it("etapas do modo zero: copy ausente, falha de copy, imagem parcial e pronto", () => {
    const base: Partial<JobParaEtapas> = {
      mode: "zero",
      doc: { fases: { plano: { status: "pendente" }, slides: { status: "pendente" } }, slides: [{ status: "pendente" }] },
    }
    expect(estagiosDoJob(job({ ...base, status: "art" })).map((e) => e.estado))
      .toEqual(["ativo", "pendente", "pendente", "pendente"])
    expect(estagiosDoJob(job({ ...base, status: "failed" })).map((e) => e.estado))
      .toEqual(["falhou", "pendente", "pendente", "falhou"])
    expect(estagiosDoJob(job({
      ...base,
      status: "copy",
      copy: { headline: "Oi", slides: [] },
      doc: { fases: { plano: { status: "pendente" }, slides: { status: "falhou" } }, slides: [{ status: "pronto" }, { status: "falhou" }] },
    })).map((e) => e.estado)).toEqual(["pronto", "falhou", "pendente", "falhou"])
    expect(estagiosDoJob(job({
      ...base,
      status: "ready",
      copy: { headline: "Oi", slides: [] },
      doc: { fases: { plano: { status: "pendente" }, slides: { status: "pronto" } }, slides: [{ status: "pronto" }, { status: "pronto" }] },
    })).map((e) => e.estado)).toEqual(["pronto", "pronto", "pronto", "pronto"])
  })
})
