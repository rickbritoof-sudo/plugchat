import { describe, expect, it } from "vitest"
import {
  aplicarTemplate, docParaHtml, docParaJson, montarDoc, montarSharedCss, redimensionar,
  sanitizarCss, svgDoDoc,
} from "./index"
import { temaDasCores } from "./tema"

const tema = temaDasCores({ primary: "#3D5BF5", secondary: "#0F172A", accent: "#F59E0B" })
const marca = { nome: "Padaria do Bairro", logoUrl: "/api/estudio/logo/abc" }
const campos = {
  rotulo: "Novidade",
  titulo: "Pão quente às seis",
  destaque: "seis",
  texto: "Massa de fermentação natural, assada de madrugada.",
  botao: "Passe por aqui",
  imagem: "/api/estudio/midia/foto",
}

const slide = () =>
  montarDoc({ template: "miolo-passo", campos, width: 1080, height: 1350, tema, marca })!

describe("montarDoc", () => {
  it("monta um slide com tema, marca, dimensões e CSS sanitizado", () => {
    const doc = slide()
    expect(doc.id).toBe("miolo-passo")
    expect(doc.width).toBe(1080)
    expect(doc.height).toBe(1350)
    expect(doc.fundo).toBe("claro")
    expect(doc.tema.primaria).toBe("#3D5BF5")
    expect(doc.marca).toEqual(marca)
    expect(doc.sharedCss).toContain("--bc-primaria:#3D5BF5")
    expect(doc.css).toContain("#slide.bc-tpl-miolo-passo{width:1080px;height:1350px}")
    expect(sanitizarCss(doc.sharedCss)).toBe(doc.sharedCss)
    expect(sanitizarCss(doc.css)).toBe(doc.css)
    expect(doc.markup).toContain("Pão quente às")
    expect(doc.markup).toContain('<span class="bc-destaque">seis</span>')
    expect(doc.markup).toContain('/api/estudio/midia/foto')
    expect(doc.fonts).toContain("Inter")
  })

  it("respeita o fundo escolhido quando o template aceita", () => {
    const doc = montarDoc({ template: "miolo-texto", campos, width: 1080, height: 1080, tema, marca, fundo: "marca" })
    expect(doc?.fundo).toBe("marca")
    expect(doc?.markup).toContain("bc-fundo-marca")
  })

  it("falha fechado em template desconhecido, tamanho inválido ou campo obrigatório ausente", () => {
    expect(montarDoc({ template: "nao-existe", campos, width: 1080, height: 1350 })).toBeNull()
    expect(montarDoc({ template: "miolo-passo", campos, width: 50, height: 1350 })).toBeNull()
    expect(montarDoc({ template: "miolo-passo", campos, width: Number.NaN, height: 1350 })).toBeNull()
    expect(montarDoc({ template: "miolo-passo", campos, width: 9000, height: 1350 })).toBeNull()
    expect(montarDoc({ template: "miolo-passo", campos: {}, width: 1080, height: 1350 })).toBeNull()
  })

  it("normaliza campos sujos antes de renderizar", () => {
    const doc = montarDoc({
      template: "miolo-noticia",
      campos: {
        titulo: "  Notícia   do   bairro  ",
        imagem: "https://evil.example/x.png",
        itens: "nao-e-lista",
      },
      width: 1080,
      height: 1350,
      tema,
      marca,
    })!
    expect(doc.markup).toContain("Notícia do bairro")
    expect(doc.markup).not.toContain("evil.example")
    expect(doc.campos.imagem).toBeUndefined()
  })

  it("redimensiona mantendo template, tema e marca", () => {
    const doc = slide()
    const quadrado = redimensionar(doc, 1080, 1080)!
    expect(quadrado.width).toBe(1080)
    expect(quadrado.height).toBe(1080)
    expect(quadrado.id).toBe(doc.id)
    expect(quadrado.tema).toEqual(doc.tema)
    expect(quadrado.marca).toEqual(doc.marca)
    expect(quadrado.markup).toBe(doc.markup)
    expect(quadrado.css).toContain("width:1080px;height:1080px")
  })

  it("troca o template quando os campos atendem o novo arquétipo", () => {
    const doc = slide()
    const outro = aplicarTemplate(doc, "miolo-texto")
    expect(outro?.id).toBe("miolo-texto")
    expect(outro?.markup).toContain("Pão quente às")
    expect(outro?.markup).toContain('<span class="bc-destaque">seis</span>')
    expect(aplicarTemplate(doc, "nao-existe")).toBeNull()
  })

  it("serializa o slide para o formato de armazenamento", () => {
    const doc = slide()
    const json = docParaJson(doc)
    expect(json).toMatchObject({ id: doc.id, width: 1080, height: 1350, fundo: "claro" })
    expect(json.markup).toBe(doc.markup)
    expect(json.css).toBe(doc.css)
    expect(json.sharedCss).toBe(doc.sharedCss)
    expect(json.campos?.titulo).toBe("Pão quente às seis")
  })
})

describe("montarSharedCss", () => {
  it("traz variáveis, quatro fundos, mídia e placeholder", () => {
    const css = montarSharedCss(tema)
    expect(css).toContain("--bc-realce:#F59E0B")
    expect(css).toContain("#slide.bc-fundo-claro")
    expect(css).toContain("#slide.bc-fundo-escuro")
    expect(css).toContain("#slide.bc-fundo-marca")
    expect(css).toContain("#slide.bc-fundo-destaque")
    expect(css).toContain("#slide .bc-midia")
    expect(css).toContain("bc-placeholder")
    expect(sanitizarCss(css)).toBe(css)
  })
})

describe("docParaHtml e svgDoDoc", () => {
  it("gera HTML autônomo com charset, css, fontes e markup", () => {
    const doc = slide()
    const html = docParaHtml(doc, { fontesCss: "@font-face{font-family:Inter;src:url(data:font/woff2;base64,AA==)}" })
    expect(html.startsWith("<!doctype html>")).toBe(true)
    expect(html).toContain('<meta charset="utf-8">')
    expect(html).toContain(doc.sharedCss)
    expect(html).toContain(doc.css)
    expect(html).toContain(doc.markup)
    expect(html).toContain("@font-face{font-family:Inter")
  })

  it("gera SVG com foreignObject, CSS em CDATA e img auto-fechada", () => {
    const doc = slide()
    const svg = svgDoDoc(doc)
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"')).toBe(true)
    expect(svg).toContain('<foreignObject x="0" y="0" width="1080" height="1350">')
    expect(svg).toContain('<div xmlns="http://www.w3.org/1999/xhtml"')
    expect(svg).toContain("<style><![CDATA[")
    expect(svg).toContain("]]></style>")
    expect(svg).toMatch(/<img [^>]+\/>/)
    expect(svg.match(/<img [^>]+>/g)?.every((tag) => tag.endsWith("/>"))).toBe(true)
  })
})
