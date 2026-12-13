// Os ajustes vêm do banco e do browser: nenhum dos dois é confiável. Aqui o alvo é o que
// não pode regredir em silêncio: lixo vira "sem ajuste", e nenhum arraste tira a camada da
// zona segura nem encolhe a caixa abaixo do legível.

import { describe, expect, it } from "vitest"
import { AJUSTE_MAX, aplicarCaixa, aplicarPonto, ajustesPintados, lerAjustes, semAjustes } from "./ajustes"

describe("lerAjustes", () => {
  it("lixo vira nenhum ajuste", () => {
    expect(lerAjustes(null)).toEqual({})
    expect(lerAjustes("x")).toEqual({})
    expect(lerAjustes([1, 2])).toEqual({})
    expect(lerAjustes({ texto: "nao" })).toEqual({})
    expect(lerAjustes({ cta: { dx: "a", dy: 2 } })).toEqual({})
    expect(lerAjustes({ cta: { dx: 1 } })).toEqual({})
  })

  it("arredonda e limita o que veio do banco", () => {
    expect(lerAjustes({ texto: { dx: 12.6, dy: -3.4 } })).toEqual({ texto: { dx: 13, dy: -3 } })
    expect(lerAjustes({ foto: { dx: 1e9, dy: -1e9 } }).foto).toEqual({ dx: AJUSTE_MAX, dy: -AJUSTE_MAX })
  })

  it("largura e altura só entram quando são positivas", () => {
    expect(lerAjustes({ texto: { dx: 0, dy: 0, w: 0, h: -10 } })).toEqual({ texto: { dx: 0, dy: 0 } })
    expect(lerAjustes({ texto: { dx: 0, dy: 0, w: 300, h: 120 } })).toEqual({
      texto: { dx: 0, dy: 0, w: 300, h: 120 },
    })
  })

  it("camada desconhecida não passa", () => {
    expect(lerAjustes({ titulo: { dx: 10, dy: 10 } })).toEqual({})
    expect(lerAjustes({ cta: { dx: 10, dy: 10 }, lixo: true })).toEqual({ cta: { dx: 10, dy: 10 } })
  })
})

describe("aplicarCaixa", () => {
  const lim = { esq: 50, dir: 950, topo: 40, baixo: 1150 }
  const caixa = { x: 100, y: 200, w: 400, h: 300 }

  it("sem ajuste devolve a mesma caixa", () => {
    expect(aplicarCaixa(caixa, undefined, lim)).toEqual(caixa)
  })

  it("aplica o delta e mantém a caixa dentro dos limites", () => {
    expect(aplicarCaixa(caixa, { dx: 20, dy: 30 }, lim)).toEqual({ ...caixa, x: 120, y: 230 })
    const presa = aplicarCaixa(caixa, { dx: 99999, dy: 99999 }, lim)
    expect(presa.x + presa.w).toBe(lim.dir)
    expect(presa.y + presa.h).toBe(lim.baixo)
  })

  it("não encolhe abaixo do mínimo legível", () => {
    const r = aplicarCaixa(caixa, { dx: 0, dy: 0, w: 10, h: 10 }, lim)
    expect(r.w).toBeGreaterThanOrEqual(Math.round((lim.dir - lim.esq) * 0.34))
    expect(r.h).toBeGreaterThanOrEqual(Math.round((lim.baixo - lim.topo) * 0.14))
  })

  it("largura maior que a zona segura é cortada no limite", () => {
    const r = aplicarCaixa(caixa, { dx: 0, dy: 0, w: 99999, h: 99999 }, lim)
    expect(r.w).toBe(lim.dir - lim.esq)
    expect(r.h).toBe(lim.baixo - lim.topo)
    expect(r.x).toBe(lim.esq)
    expect(r.y).toBe(lim.topo)
  })
})

describe("aplicarPonto", () => {
  const lim = { x0: 10, x1: 900, y0: 10, y1: 1000 }

  it("sem ajuste devolve o mesmo ponto", () => {
    expect(aplicarPonto({ x: 100, y: 900 }, undefined, lim)).toEqual({ x: 100, y: 900 })
  })

  it("gruda na borda em vez de sair da peça", () => {
    expect(aplicarPonto({ x: 100, y: 900 }, { dx: 99999, dy: -99999 }, lim)).toEqual({ x: 900, y: 10 })
    expect(aplicarPonto({ x: 100, y: 900 }, { dx: -99999, dy: 99999 }, lim)).toEqual({ x: 10, y: 1000 })
  })
})

describe("semAjustes", () => {
  it("detecta o vazio", () => {
    expect(semAjustes({})).toBe(true)
    expect(semAjustes({ texto: { dx: 0, dy: 0 } })).toBe(false)
    expect(semAjustes({ foto: { dx: 0, dy: 0 } })).toBe(false)
  })
})

describe("ajustesPintados", () => {
  const zero = { dx: 0, dy: 0 }
  const desvio = (d: Partial<Record<"texto" | "cta" | "logo" | "foto", { dx: number; dy: number }>>) => ({
    texto: d.texto ?? zero, cta: d.cta ?? zero, logo: d.logo ?? zero, foto: d.foto ?? zero,
  })

  it("sem mudança devolve o mesmo objeto, para a tela não repintar", () => {
    const a = { texto: { dx: 12, dy: 4 } }
    expect(ajustesPintados(a, desvio({ texto: { dx: 12, dy: 4 } }))).toBe(a)
    const vazio = {}
    expect(ajustesPintados(vazio, desvio({}))).toBe(vazio)
  })

  it("troca o pedido pelo pintado quando o limite cortou o arraste", () => {
    // A caixa ocupa a largura toda da zona: 118 px para a direita não pintam nada.
    const a = { texto: { dx: 118, dy: 93 } }
    expect(ajustesPintados(a, desvio({ texto: { dx: 0, dy: 93 } }))).toEqual({ texto: { dx: 0, dy: 93 } })
  })

  it("mantém a largura e a altura do texto", () => {
    const a = { texto: { dx: 300, dy: 0, w: 620, h: 240 } }
    expect(ajustesPintados(a, desvio({ texto: { dx: 40, dy: 0 } }))).toEqual({
      texto: { dx: 40, dy: 0, w: 620, h: 240 },
    })
  })

  it("só cria a camada que foi pintada", () => {
    expect(ajustesPintados({}, desvio({ foto: { dx: -30, dy: 12 } }))).toEqual({
      foto: { dx: -30, dy: 12 },
    })
    expect(ajustesPintados({}, desvio({ cta: { dx: 0, dy: 24 } }))).toEqual({
      cta: { dx: 0, dy: 24 },
    })
  })

  it("não inventa camada para o que ficou no lugar", () => {
    expect(ajustesPintados({}, desvio({}))).toEqual({})
  })
})
