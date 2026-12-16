// Prova a planta sem browser: um contexto falso com medida de texto previsível.
//
// O harness de Chrome continua sendo a fonte da verdade visual (9/9 combinações medidas
// em 3 formatos x 3 layouts). Aqui o alvo é o que não pode regredir em silêncio: nenhuma
// caixa sai da zona segura, o corpo nunca invade o título, e texto longo é cortado com
// reticências em vez de vazar por cima do CTA.

import { describe, expect, it } from "vitest"
import { FORMATOS, componivel, zonaDa, type CopySlide, type Marca } from "@/lib/brand-contract"
import type { Ajustes } from "./ajustes"
import { LAYOUTS, contraste, fotoDoSlide, luminancia, planejar, type Layout } from "./compose"

/**
 * Manrope mede cerca de 0,55 em por caractere na média. A aproximação é grosseira de
 * propósito: se a planta se mantém dentro da caixa com esta medida, ela não depende de
 * métricas exatas do navegador para falhar.
 */
function ctxFalso(): CanvasRenderingContext2D {
  const ctx = {
    font: "800 100px Manrope, sans-serif",
    measureText(texto: string) {
      const px = Number(/(\d+(?:\.\d+)?)px/.exec(ctx.font)?.[1] ?? 16)
      return { width: texto.length * px * 0.55 }
    },
  }
  return ctx as unknown as CanvasRenderingContext2D
}

const marca: Marca = {
  id: "00000000-0000-0000-0000-000000000001",
  name: "Padaria do Bairro",
  description: null,
  website: null,
  instagram_handle: null,
  language: "pt",
  objective: "engage",
  unique_value: null,
  products: null,
  ideal_customer: null,
  pain_points: null,
  desires: null,
  objections: null,
  personality: null,
  tone: "direta e calorosa",
  formality: 2,
  words_use: null,
  words_avoid: null,
  colors: { primary: "#2B1B12", secondary: "#C97B3C", accent: "#F2D7B6" },
  visual_style: null,
  visual_description: null,
  safe_zones: { feed: { top: 8, bottom: 26, left: 6, right: 6 } },
  design_directives: [],
  sector: "padaria",
  logo_id: null,
  locations: [],
}

const slide: CopySlide = {
  headline: "Sexta começa com pão quente",
  body: "Fermentação natural, sem pressa. Do forno às 6h.",
  cta: "Passe por aqui",
}

const plano = (formatoId: keyof typeof FORMATOS, layout: Layout, s: CopySlide = slide, logo = true, ajustes?: Ajustes) =>
  planejar(ctxFalso(), { slide: s, marca, formato: FORMATOS[formatoId], layout, ajustes }, logo)

const zonaGrafada = (formato: { width: number; height: number; zone: string }) => {
  // A zona vem do mesmo lugar que o compositor usa: feed tem override da marca, as outras
  // caem no padrão. Repetir a conta aqui com o mapa errado é como o primeiro teste mentiu.
  const z = zonaDa(marca, formato as Parameters<typeof zonaDa>[1])
  return {
    esq: Math.round((formato.width * z.left) / 100),
    dir: formato.width - Math.round((formato.width * z.right) / 100),
    topo: Math.round((formato.height * z.top) / 100),
    baixo: formato.height - Math.round((formato.height * z.bottom) / 100),
  }
}

describe("planejar", () => {
  // A thread and a photo have no canvas: the composer never sees them, so they are not part
  // of the layout matrix. The filter is the same predicate the job uses.
  const combinacoes = Object.values(FORMATOS)
    .filter(componivel)
    .flatMap((f) => LAYOUTS.map((layout) => [f.id, layout, f] as const))

  it("cobre 8 formatos x 3 layouts", () => {
    // 3 feed shapes + landscape + WhatsApp banner + 3 print sheets.
    expect(combinacoes).toHaveLength(24)
  })

  it("o formato de texto e o de foto não entram na matriz", () => {
    expect(componivel(FORMATOS["text-fio"])).toBe(false)
    expect(componivel(FORMATOS["foto-4x5"])).toBe(false)
    expect(combinacoes.some(([id]) => id === "text-fio" || id === "foto-4x5")).toBe(false)
  })

  for (const [id, layout, formato] of combinacoes) {
    it(`${id} / ${layout}: cada elemento fica dentro da zona segura`, () => {
      const p = plano(id, layout)
      const z = zonaGrafada(formato)
      const dentro = (r: { x: number; y: number; w: number; h: number }) =>
        r.x >= z.esq - 0.5 &&
        r.x + r.w <= z.dir + 0.5 &&
        r.y >= z.topo - 0.5 &&
        r.y + r.h <= z.baixo + 0.5

      expect(dentro(p.caixa), "caixa de texto").toBe(true)
      expect(p.logo, "a logo existe quando pedida").not.toBeNull()
      expect(dentro(p.logo!), "logo").toBe(true)
      expect(p.cta, "o CTA existe").not.toBeNull()
      expect(p.cta!.x).toBeGreaterThanOrEqual(z.esq - 0.5)
      expect(p.cta!.y - p.cta!.tamanho).toBeGreaterThanOrEqual(z.topo - 0.5)
      expect(p.cta!.y).toBeLessThanOrEqual(z.baixo + 0.5)
    })

    it(`${id} / ${layout}: título, corpo e rodapé não se sobrepõem`, () => {
      const p = plano(id, layout)
      const fimTitulo = p.titulo.y + p.titulo.altura
      expect(p.titulo.altura).toBeLessThanOrEqual(p.caixa.h + 0.5)

      if (!p.corpo) return
      expect(p.corpo.y).toBeGreaterThanOrEqual(fimTitulo - 0.5)
      expect(p.corpo.y + p.corpo.altura).toBeLessThanOrEqual(p.caixa.y + p.caixa.h + 0.5)
      expect(p.corpo.y + p.corpo.altura).toBeLessThanOrEqual(p.fundo + 0.5)
    })
  }

  it("sem corpo, o título usa a caixa inteira", () => {
    const comCorpo = plano("feed-4x5", "faixa-baixa")
    const semCorpo = plano("feed-4x5", "faixa-baixa", { ...slide, body: "" })
    expect(semCorpo.corpo).toBeNull()
    expect(semCorpo.titulo.altura).toBeGreaterThanOrEqual(comCorpo.titulo.altura)
  })

  it("título muito longo cabe na caixa em qualquer formato", () => {
    const longo = "Sexta começa com pão quente de fermentação natural feito de madrugada no forno a lenha do bairro inteiro"
    for (const id of Object.keys(FORMATOS) as Array<keyof typeof FORMATOS>) {
      for (const layout of LAYOUTS) {
        const p = plano(id, layout, { headline: longo, body: "", cta: undefined })
        expect(p.titulo.y + p.titulo.altura).toBeLessThanOrEqual(p.caixa.y + p.caixa.h + 0.5)
        expect(p.fundo).toBeLessThanOrEqual(FORMATOS[id].height)
      }
    }
  })

  it("título que não cabe nem no tamanho mínimo é cortado com reticências", () => {
    // 191x100 é o formato mais baixo: a caixa não comporta um texto de 400 caracteres.
    const enorme = Array.from({ length: 12 }, (_, i) => `palavra ${i + 1}`).join(" ")
    const p = plano("feed-191x100", "cheia", { headline: enorme, body: "", cta: undefined })
    expect(p.titulo.linhas.at(-1)?.endsWith("…")).toBe(true)
    expect(p.titulo.y + p.titulo.altura).toBeLessThanOrEqual(p.caixa.y + p.caixa.h + 0.5)
  })

  it("corpo muito longo é cortado dentro da caixa, sem chegar ao CTA", () => {
    const corpoLongo = Array.from({ length: 40 }, (_, i) => `linha ${i + 1} do texto corrido`).join(" ")
    for (const layout of LAYOUTS) {
      const p = plano("feed-4x5", layout, { ...slide, body: corpoLongo })
      expect(p.corpo).not.toBeNull()
      expect(p.corpo!.y + p.corpo!.altura).toBeLessThanOrEqual(p.caixa.y + p.caixa.h + 0.5)
      expect(p.corpo!.y + p.corpo!.altura).toBeLessThanOrEqual(p.fundo + 0.5)
    }
  })

  it("logo desligada continua reservando o rodapé para o CTA", () => {
    const p = plano("feed-1x1", "faixa-baixa", slide, false)
    expect(p.logo).toBeNull()
    expect(p.cta!.y).toBeLessThanOrEqual(FORMATOS["feed-1x1"].height)
    expect(p.corpo!.y + p.corpo!.altura).toBeLessThanOrEqual(p.fundo + 0.5)
  })

  it("o impresso escala a manchete além do teto do feed", () => {
    const cartaz = plano("print-a3", "faixa-baixa")
    expect(cartaz.titulo.tamanho).toBeGreaterThan(140)
    // And the same headline is still fully inside its box, not clipped.
    expect(cartaz.titulo.y + cartaz.titulo.altura).toBeLessThanOrEqual(cartaz.caixa.y + cartaz.caixa.h + 0.5)
  })

  it("sem ajustes, a planta é a de sempre", () => {
    const a = plano("feed-1x1", "faixa-lateral")
    const b = plano("feed-1x1", "faixa-lateral", slide, true, {})
    expect(b.caixa).toEqual(a.caixa)
    expect(b.cta).toEqual(a.cta)
    expect(b.logo).toEqual(a.logo)
  })

  it("um ajuste move a caixa e ela continua dentro da zona segura", () => {
    const z = zonaGrafada(FORMATOS["feed-4x5"])
    const base = plano("feed-4x5", "faixa-baixa")
    const p = plano("feed-4x5", "faixa-baixa", slide, true, { texto: { dx: 30, dy: 40, w: 600 } })
    expect(p.caixa.x).toBe(base.caixa.x + 30)
    expect(p.caixa.y).toBe(base.caixa.y + 40)
    expect(p.caixa.x + p.caixa.w).toBeLessThanOrEqual(z.dir + 0.5)
    expect(p.caixa.y + p.caixa.h).toBeLessThanOrEqual(z.baixo + 0.5)
  })

  it("um arraste absurdo gruda na borda em vez de sair da peça", () => {
    const z = zonaGrafada(FORMATOS["feed-4x5"])
    const p = plano("feed-4x5", "faixa-baixa", slide, true, { texto: { dx: 99999, dy: 99999 } })
    expect(p.caixa.x).toBeGreaterThanOrEqual(z.esq - 0.5)
    expect(p.caixa.y).toBeGreaterThanOrEqual(z.topo - 0.5)
    expect(p.caixa.x + p.caixa.w).toBeLessThanOrEqual(z.dir + 0.5)
    expect(p.caixa.y + p.caixa.h).toBeLessThanOrEqual(z.baixo + 0.5)
  })

  it("CTA deslocado para fora gruda na zona segura", () => {
    const z = zonaGrafada(FORMATOS["feed-1x1"])
    const p = plano("feed-1x1", "faixa-baixa", slide, true, { cta: { dx: 99999, dy: -99999 } })
    expect(p.cta!.x).toBeGreaterThanOrEqual(z.esq - 0.5)
    expect(p.cta!.x).toBeLessThanOrEqual(z.dir + 0.5)
    expect(p.cta!.y - p.cta!.tamanho).toBeGreaterThanOrEqual(z.topo - 0.5)
    expect(p.cta!.y).toBeLessThanOrEqual(z.baixo + 0.5)
  })

  it("logo deslocada nunca passa da borda segura", () => {
    const z = zonaGrafada(FORMATOS["feed-4x5"])
    const p = plano("feed-4x5", "faixa-baixa", slide, true, { logo: { dx: -99999, dy: 99999 } })
    expect(p.logo!.x).toBeGreaterThanOrEqual(z.esq - 0.5)
    expect(p.logo!.x + p.logo!.w).toBeLessThanOrEqual(z.dir + 0.5)
    expect(p.logo!.y).toBeGreaterThanOrEqual(z.topo - 0.5)
    expect(p.logo!.y + p.logo!.h).toBeLessThanOrEqual(z.baixo + 0.5)
  })
})

describe("contraste", () => {
  it("fundo escuro pede texto branco", () => {
    expect(luminancia("#2B1B12")).toBeLessThan(0.05)
    expect(contraste("#2B1B12")).toBe("#FFFFFF")
  })

  it("fundo claro pede texto escuro", () => {
    expect(luminancia("#F2D7B6")).toBeGreaterThan(0.45)
    expect(contraste("#F2D7B6")).toBe("#0B1020")
  })

  it("aceita hex de 3 dígitos e lixo sem explodir", () => {
    expect(luminancia("#fff")).toBeCloseTo(1, 5)
    expect(luminancia("nao-e-cor")).toBe(0)
  })
})

describe("foto por slide", () => {
  const a = "/api/estudio/doc-imagem/00000000-0000-0000-0000-000000000001"
  const b = "/api/estudio/doc-imagem/00000000-0000-0000-0000-000000000002"
  const c = "/api/estudio/doc-imagem/00000000-0000-0000-0000-000000000003"

  it("cada slide usa a própria foto quando ela existe", () => {
    expect(fotoDoSlide([a, b, c], 0)).toBe(a)
    expect(fotoDoSlide([a, b, c], 1)).toBe(b)
    expect(fotoDoSlide([a, b, c], 2)).toBe(c)
  })

  it("slot pendente ou ausente cai na primeira foto utilizável", () => {
    expect(fotoDoSlide([a, null, c], 1)).toBe(a)
    // `media` menor que `slides`: the missing tail also falls back instead of blanking.
    expect(fotoDoSlide([a], 2)).toBe(a)
    expect(fotoDoSlide([null, null, b], 0)).toBe(b)
    expect(fotoDoSlide(undefined, 1)).toBeNull()
    expect(fotoDoSlide([null, ""], 0)).toBeNull()
  })
})
