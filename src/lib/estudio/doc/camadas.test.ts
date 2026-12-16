import { describe, expect, it } from "vitest"
import {
  camadaParaHtml, comporSlide, criarCamada, lerCamadas, lerFundoCor, lerFundoImagem,
  redimensionarCaixa, redimensionarCamadas, separarBase,
} from "./camadas"
import { montarDoc, docParaJson } from "./render"
import type { Camada, DocSlideJson } from "./tipos"

const base = (): DocSlideJson => {
  const doc = montarDoc({
    template: "capa-lista",
    campos: { rotulo: "Padaria", titulo: "Pao quente as 6h", itens: ["Forno a lenha", "Cafe coado"] },
    width: 1080,
    height: 1350,
    tema: { primary: "#C2410C", secondary: "#1D4ED8", accent: "#F59E0B" } as never,
  })
  if (!doc) throw new Error("template nao montou")
  return docParaJson(doc)
}

const camadaTexto = (over: Partial<Camada> = {}): Camada => ({
  id: "c-texto",
  tipo: "texto",
  x: 100,
  y: 200,
  w: 420,
  h: 160,
  rotacao: 0,
  opacidade: 1,
  cor: "#0B1020",
  texto: "Forno ligado",
  fonte: "titulo",
  tamanho: 64,
  peso: 700,
  alinhamento: "left",
  raio: 12,
  ...over,
})

describe("camadas", () => {
  it("compoe camadas no markup e preserva o template base", () => {
    const slide = comporSlide({ ...base(), camadas: [camadaTexto({ fundo: "#FFFFFF" })] })
    expect(slide.markup).toContain('data-bc-camadas="1"')
    expect(slide.markup).toContain('data-camada="c-texto"')
    expect(slide.markup).toContain('bc-tpl-capa-lista')
    expect(slide.camadas).toHaveLength(1)
    const separado = separarBase(slide.markup)
    expect(separado?.template).toBe("capa-lista")
    expect(separado?.inner).not.toContain("data-bc-camadas")
  })

  it("recompor sem camadas remove o wrapper antigo", () => {
    const com = comporSlide({ ...base(), camadas: [camadaTexto()] })
    const sem = comporSlide({ ...com, camadas: [] })
    expect(sem.markup).not.toContain("data-bc-camadas")
    expect(sem.camadas).toBeUndefined()
  })

  it("aceita fundo proprio por cor ou por imagem privada", () => {
    const comCor = comporSlide({ ...base(), fundoCor: "#112233" })
    expect(comCor.fundoCor).toBe("#112233")
    expect(comCor.markup).toContain("background:#112233")
    const comImagem = comporSlide({ ...base(), fundoImagem: "/api/estudio/doc-imagem/abc" })
    expect(comImagem.markup).toContain('class="bc-fundo-imagem"')
    expect(comImagem.markup).toContain("z-index:-1")
    const limpo = comporSlide({ ...comImagem, fundoImagem: undefined })
    expect(limpo.markup).not.toContain("bc-fundo-imagem")
  })

  it("descarta valores invalidos de fundo e camadas", () => {
    expect(lerFundoCor("javascript:alert(1)")).toBeUndefined()
    expect(lerFundoImagem("https://evil.example/x.png")).toBeUndefined()
    expect(lerFundoImagem("/api/estudio/doc-imagem/../../x")).toBeUndefined()
    expect(camadaParaHtml(camadaTexto({ texto: "<script>x</script>" }))).not.toContain("<script>")
    const lidas = lerCamadas([
      { tipo: "texto", id: "ok", texto: "oi", x: 1e9, y: -1e9, w: 400, h: 100 },
      { tipo: "imagem", id: "sem-src" },
      { tipo: "circulo", id: "ok", cor: "red;background:url(x)" },
      { tipo: "desconhecido" },
    ])
    expect(lidas.map((c) => c.tipo)).toEqual(["texto", "circulo"])
    expect(lidas[0].x).toBeLessThanOrEqual(6000)
    expect(lidas[0].y).toBeGreaterThanOrEqual(-6000)
    expect(lidas[1].cor).toMatch(/^#[0-9A-F]{6}$/)
  })

  it("cria camadas com geometria dentro do slide", () => {
    for (const tipo of ["texto", "imagem", "circulo", "retangulo"] as const) {
      const c = criarCamada(tipo, 1080, 1920, { src: "/api/estudio/doc-imagem/abc", imagemW: 800, imagemH: 600 })
      expect(c.x).toBeGreaterThanOrEqual(0)
      expect(c.y).toBeGreaterThanOrEqual(0)
      expect(c.w).toBeGreaterThan(0)
      expect(c.h).toBeGreaterThan(0)
      expect(c.id).toMatch(/^c-/)
    }
  })

  it("redimensiona para outro formato mantendo o centro", () => {
    const originais = [camadaTexto({ x: 100, y: 200, w: 400, h: 200 })]
    const escaladas = redimensionarCamadas(originais, 1080, 1350, 1080, 1920)
    expect(escaladas[0].w).toBe(400)
    expect(escaladas[0].h).toBe(200)
    expect(escaladas[0].y).toBe(Math.round((200 + 100) * (1920 / 1350) - 100))
  })

  it("alca sudeste redimensiona mantendo a ancora noroeste", () => {
    const c = camadaTexto()
    const r = redimensionarCaixa(c, "se", 50, -20, 1080, 1350)
    expect(r.x).toBe(c.x)
    expect(r.y).toBe(c.y)
    expect(r.w).toBe(c.w + 50)
    expect(r.h).toBe(c.h - 20)
    const minimo = redimensionarCaixa(c, "nw", 1000, 1000, 1080, 1350)
    expect(minimo.w).toBeGreaterThanOrEqual(24)
    expect(minimo.h).toBeGreaterThanOrEqual(24)
  })
})
