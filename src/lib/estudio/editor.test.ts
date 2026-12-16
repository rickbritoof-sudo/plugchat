import { describe, expect, it } from "vitest"
import { montarDoc, docParaJson } from "./doc/render"
import { criarCamada } from "./doc/camadas"
import type { DocSlideJson } from "./doc/tipos"
import {
  adicionarCamada, atualizarCamada, contadoresDeLegenda, contarLegenda, duplicarSlide,
  lerHashtagsTexto, moverCamada, moverSlide, nomeArquivoEditor, removerCamada, removerSlide,
  slidesDoJob, trocarFundo,
} from "./editor"

const slide = (titulo = "Titulo"): DocSlideJson => {
  const doc = montarDoc({
    template: "capa-lista",
    campos: { rotulo: "Padaria", titulo, itens: ["Forno a lenha", "Cafe coado"] },
    width: 1080,
    height: 1350,
  })
  if (!doc) throw new Error("template nao montou")
  return docParaJson(doc)
}

describe("editor puro", () => {
  it("conta legenda e hashtags por plataforma", () => {
    expect(contarLegenda("Ola", ["#pao", "#cafe"])).toBe(3 + 1 + 10)
    expect(contarLegenda("", ["#pao"])).toBe(4)
    const [ig, x] = contadoresDeLegenda("a".repeat(280), ["#pao"], ["instagram", "x", "desconhecida"])
    expect(ig).toMatchObject({ plataforma: "instagram", limite: 2200, excedeu: false })
    expect(x).toMatchObject({ plataforma: "x", limite: 280, excedeu: true })
    expect(contadoresDeLegenda("oi", [])[0].plataforma).toBe("instagram")
  })

  it("limpa hashtags digitadas e remove duplicadas", () => {
    expect(lerHashtagsTexto("#pao, cafe  #PAO;  ##forno")).toEqual(["#pao", "#cafe", "#PAO", "#forno"])
  })

  it("duplica, move e remove slides respeitando o teto", () => {
    const lista = [slide("Um"), slide("Dois")]
    const dup = duplicarSlide(lista, 0)
    expect(dup?.map((s) => s.campos?.titulo)).toEqual(["Um", "Um", "Dois"])
    expect(dup?.[1].markup).toBe(dup?.[0].markup)
    expect(moverSlide(lista, 0, 1).map((s) => s.campos?.titulo)).toEqual(["Dois", "Um"])
    expect(removerSlide([slide("Unico")], 0)).toBeNull()
    expect(removerSlide(lista, 0)?.map((s) => s.campos?.titulo)).toEqual(["Dois"])
    let cheio = [slide("0")]
    for (let i = 1; i < 10; i++) cheio = duplicarSlide(cheio, 0) ?? cheio
    expect(cheio).toHaveLength(10)
    expect(duplicarSlide(cheio, 0)).toBeNull()
  })

  it("aplica operacoes de camada e fundo", () => {
    const original = slide()
    const texto = criarCamada("texto", 1080, 1350, { texto: "Manha" })
    const com = adicionarCamada(original, texto)
    expect(com.camadas).toHaveLength(1)
    expect(com.markup).toContain('data-camada="' + texto.id + '"')
    const movida = atualizarCamada(com, texto.id, { x: 300, cor: "#FF0000" })
    expect(movida.camadas?.[0].x).toBe(300)
    expect(movida.camadas?.[0].cor).toBe("#FF0000")
    const segunda = criarCamada("circulo", 1080, 1350)
    const duas = adicionarCamada(movida, segunda)
    expect(moverCamada(duas, segunda.id, -1).camadas?.[0].id).toBe(segunda.id)
    expect(removerCamada(duas, texto.id).camadas).toHaveLength(1)
    const escuro = trocarFundo(duas, "escuro")
    expect(escuro.fundo).toBe("escuro")
    expect(escuro.markup).toContain("bc-fundo-escuro")
    expect(escuro.camadas).toHaveLength(2)
  })

  it("le slides do job e gera nome de arquivo limpo", () => {
    const s = slide()
    const lidos = slidesDoJob({ doc: { slides: [{ slide: s }, { imagem: "/api/x" }, { slide: null }] } })
    expect(lidos).toHaveLength(1)
    lidos[0].campos!.titulo = "alterado"
    expect(s.campos?.titulo).toBe("Titulo")
    expect(nomeArquivoEditor("Padaria QA", "feed-4x5", "slide-01", "jpg")).toBe("padaria-qa-feed-4x5-slide-01.jpg")
    expect(nomeArquivoEditor("", "", "todas", ".pdf")).toBe("peca-post-todas.pdf")
  })
})
